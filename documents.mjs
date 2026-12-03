import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

function resolveDocument(project, relative) {
  if (typeof relative !== "string") throw new Error("document path must be a string");
  const parts = relative.split("/");
  if (parts.some((part) => !part || part.startsWith(".") || /[<>:"\\|?*\x00-\x1f]|[ .]$/.test(part)
      || /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(part))) {
    throw new Error("document path must use portable, project-relative segments");
  }
  const file = parts.at(-1);
  const adr = /^\d{4,}-[\p{L}\p{N}][\p{L}\p{N}-]*\.md$/u.test(file)
    && parts.at(-2) === "adr" && parts.at(-3) === "docs";
  if (file !== "GLOSSARY.md" && relative !== "GLOSSARY-MAP.md" && !adr) {
    throw new Error(`unsupported document path: ${relative}`);
  }

  let target = fs.realpathSync.native(project);
  for (const [i, part] of parts.entries()) {
    target = path.join(target, part);
    const info = fs.lstatSync(target, { throwIfNoEntry: false });
    if (info && (i === parts.length - 1 ? !info.isFile() : !info.isDirectory())) {
      throw new Error(`document path crosses a link or non-regular entry: ${relative}`);
    }
  }
  return { target, adr };
}

function readDocument(target) {
  try { return fs.readFileSync(target, "utf8"); } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

function planDocument(project, edit) {
  if (!edit || typeof edit !== "object" || Array.isArray(edit)) throw new Error("document edit must be an object");
  const { target, adr } = resolveDocument(project, edit.path);
  const keys = Object.keys(edit).filter((key) => key !== "path");
  if (keys.length !== 1) throw new Error(`provide one document operation for ${edit.path}`);
  const current = readDocument(target);
  let next;

  if (typeof edit.create === "string" && edit.create.trim()) {
    if (current !== null && current !== edit.create) throw new Error(`${edit.path} already exists with different contents`);
    next = edit.create;
  } else if (adr && typeof edit.remove === "string" && edit.remove.trim()) {
    if (current !== null && current !== edit.remove) throw new Error(`${edit.path} changed before removal`);
    next = null;
  } else if (edit.replace && typeof edit.replace.before === "string" && edit.replace.before.trim()
      && typeof edit.replace.after === "string" && edit.replace.after.trim()) {
    if (current === null) throw new Error(`${edit.path} does not exist`);
    // Match LF JSON snippets against either LF or CRLF workspace files.
    const newline = current.includes("\r\n") ? "\r\n" : "\n";
    const before = edit.replace.before.replace(/\r?\n/g, newline);
    const after = edit.replace.after.replace(/\r?\n/g, newline);
    const afterIndex = current.indexOf(after);
    const unmatched = afterIndex < 0 ? current
      : current.slice(0, afterIndex) + "\0" + current.slice(afterIndex + after.length);
    if (afterIndex >= 0 && !unmatched.includes(before) && !unmatched.includes(after)) {
      next = current; // replay after the docs were written but before the send was acknowledged
    } else {
      const start = current.indexOf(before);
      if (afterIndex >= 0 || start < 0 || current.indexOf(before, start + 1) >= 0) {
        throw new Error(`${edit.path}: replacement must match a unique current passage`);
      }
      next = current.slice(0, start) + after + current.slice(start + before.length);
    }
  } else {
    throw new Error(`invalid document operation for ${edit.path}`);
  }
  return { relative: edit.path, target, current, next };
}

export function applyDocuments(project, edits) {
  if (!Array.isArray(edits)) throw new Error("documents must be an array");
  const targets = new Set();
  const plan = edits.map((edit) => {
    const change = planDocument(project, edit);
    const key = change.target.normalize("NFC").toLowerCase();
    if (targets.has(key)) throw new Error(`duplicate document path: ${change.relative}`);
    targets.add(key);
    return change;
  });
  // Preflight the entire batch before writing. A mid-write filesystem failure leaves the
  // Send pending; replay is safe for edits that already landed.
  for (const { relative, target, current, next } of plan) {
    if (current === next) continue;
    resolveDocument(project, relative);
    if (readDocument(target) !== current) throw new Error(`${relative} changed while applying the patch`);
    if (next === null) {
      fs.unlinkSync(target);
      continue;
    }

    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temp = path.join(path.dirname(target), `.grill-${randomUUID()}.tmp`);
    try {
      const mode = current === null ? 0o600 : fs.statSync(target).mode & 0o777;
      fs.writeFileSync(temp, next, { flag: "wx", mode });
      if (current === null) fs.linkSync(temp, target); // fails if another writer created it
      else fs.renameSync(temp, target);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }
  return plan.map(({ relative }) => relative);
}
