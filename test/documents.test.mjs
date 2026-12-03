import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const server = fileURLToPath(new URL("../server.mjs", import.meta.url));

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "grill docs é "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const project = path.join(root, "worktree é");
  fs.mkdirSync(project);
  const call = (args, cwd = project, input) => spawnSync(process.execPath, [server, ...args], {
    cwd, input, encoding: "utf8", env: { ...process.env, GRILL_HOME: path.join(root, "app data") },
  });
  const session = JSON.parse(call(["new", "--topic", "Clôture financière"]).stdout).session;
  const patch = (value, cwd, fromFile = false) => {
    const json = JSON.stringify(value);
    if (!fromFile) return call(["patch", "--session", session], cwd, json);
    const file = path.join(root, "patch é.json");
    fs.writeFileSync(file, "\uFEFF" + json);
    return call(["patch", "--session", session, "--file", file], cwd);
  };
  const state = () => JSON.parse(fs.readFileSync(path.join(session, "state.json"), "utf8"));
  const read = (file) => fs.readFileSync(path.join(project, file), "utf8");
  return { root, project, patch, state, read };
}

test("settled terms and decisions are written before acknowledgement; UTF-8 BOM file patches work", (t) => {
  const { patch, project, read, state } = fixture(t);
  assert.deepEqual(fs.readdirSync(project), []);
  const glossary = "# Finance\n\n## Language\n\n**Période clôturée**:\nUne période validée.\n";
  const content = {
    agent: { handled: 1, status: "waiting" },
    terms: [{ term: "Période clôturée", def: "Une période validée." }],
    documents: [{ path: "GLOSSARY.md", create: glossary }],
  };
  const result = patch(content, project, true);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).documents, ["GLOSSARY.md"]);
  assert.equal(read("GLOSSARY.md"), glossary);
  assert.equal(state().agent.handled, 1);
  assert.equal(state().documents, undefined);
  assert.equal(fs.existsSync(path.join(project, "GLOSSARY-MAP.md")), false);
  assert.equal(fs.existsSync(path.join(project, "docs")), false);

  const map = "# Glossary Map\n\n## Contexts\n\n- [Finance](./models/finance/GLOSSARY.md)\n- [Billing](./models/billing/GLOSSARY.md)\n";
  const adr = "models/finance/docs/adr/0001-close-movements.md";
  const change = { agent: { handled: 2 }, documents: [
    { path: "GLOSSARY-MAP.md", create: map },
    { path: "models/finance/GLOSSARY.md", create: glossary },
    { path: "models/billing/GLOSSARY.md", create: "# Billing\n\n## Language\n\n**Invoice**:\nA request for payment.\n" },
    { path: adr, create: "# Retain closed movements\n\nA closed period keeps its original movements for reconciliation.\n" },
  ] };
  for (let i = 0; i < 2; i++) assert.equal(patch(change).status, 0);
  assert.equal(state().agent.handled, 2);
  assert.equal(read("GLOSSARY-MAP.md"), map);
  assert.match(read(adr), /reconciliation/);
});

test("CRLF replacements can replay, and conflicts keep the send unacknowledged", (t) => {
  const { patch, project, read, state } = fixture(t);
  const file = "GLOSSARY.md";
  fs.writeFileSync(path.join(project, file), "# Finance\r\n\r\n## Language\r\n");
  const docs = [{ path: file, replace: { before: "# Finance\n\n## Language", after: "# Finance\n\n## Language\n\n**Close**:\nA validated period." } }];
  const edit = { agent: { handled: 8 }, documents: docs };
  for (let i = 0; i < 2; i++) assert.equal(patch(edit).status, 0);
  assert.equal(read(file), "# Finance\r\n\r\n## Language\r\n\r\n**Close**:\r\nA validated period.\r\n");
  const result = patch({ agent: { handled: 9 }, documents: [
    { path: "docs/adr/0001-new.md", create: "# New\n" },
    { path: file, replace: { before: "old content", after: "new content" } },
  ] });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /unique current passage/);
  assert.equal(state().agent.handled, 8);
  assert.equal(fs.existsSync(path.join(project, "docs")), false);
});

test("document changes stay inside the original worktree and reject links and unsafe paths", (t) => {
  const { root, project, patch, state } = fixture(t);
  const outside = path.join(root, "outside");
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(project, "linked"), process.platform === "win32" ? "junction" : "dir");
  assert.match(patch({ documents: [{ path: "GLOSSARY.md", create: "# Other" }] }, outside).stderr, /original project worktree/);
  for (const candidate of ["../GLOSSARY.md", "C:/GLOSSARY.md", "GLOSSARY.md:other", ".git/GLOSSARY.md",
    "models/CON/GLOSSARY.md", "linked/GLOSSARY.md", "models/GLOSSARY-MAP.md", "README.md"]) {
    const result = patch({ agent: { handled: 1 }, documents: [{ path: candidate, create: "# Unsafe" }] });
    assert.equal(result.status, 2, candidate);
    assert.equal(state().agent.handled, undefined);
  }
  assert.deepEqual(fs.readdirSync(outside), []);
});

test("an ADR can be superseded without replay duplicating a new ADR or restoring an old one", (t) => {
  const { project, patch, state, read } = fixture(t);
  const oldAdr = "docs/adr/0001-old.md";
  const newAdr = "docs/adr/0002-new.md";
  const original = "# Old\n";
  assert.equal(patch({ documents: [{ path: oldAdr, create: original }] }).status, 0);
  const change = { agent: { handled: 2 }, documents: [
    { path: newAdr, create: "# New\n\nWe replaced the previous strategy.\n" },
    { path: oldAdr, remove: original },
  ] };
  for (let i = 0; i < 2; i++) assert.equal(patch(change).status, 0);
  assert.equal(fs.existsSync(path.join(project, oldAdr)), false);
  assert.match(read(newAdr), /replaced/);
  assert.equal(state().agent.handled, 2);
});
