import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const codex = join(repo, "node_modules", "@openai", "codex", "bin", "codex.js");
const project = mkdtempSync(join(tmpdir(), "grill codex install "));
const skill = join(project, ".agents", "skills", "grill-with-docs-ui");
let child;
let exited;
try {
  execFileSync("git", ["init", "--quiet"], { cwd: project });
  mkdirSync(skill, { recursive: true });
  for (const name of ["SKILL.md", "page.html", "server.mjs", "documents.mjs", "visual-brief.md", "references"]) {
    cpSync(join(repo, name), join(skill, name), { recursive: true });
  }

  child = spawn(process.execPath, [codex, "app-server"], { cwd: project, stdio: ["pipe", "pipe", "inherit"] });
  exited = once(child, "exit");
  const output = createInterface({ input: child.stdout });
  const send = (message) => child.stdin.write(JSON.stringify(message) + "\n");
  const timer = setTimeout(() => child.kill(), 30000);
  try {
    send({ id: 1, method: "initialize", params: { clientInfo: { name: "grill-install-test", version: "0.1.0" } } });
    let validated = false;
    for await (const line of output) {
      const message = JSON.parse(line);
      if (message.id === 1) {
        assert.ok(message.result, JSON.stringify(message.error));
        send({ method: "initialized" });
        send({ id: 2, method: "skills/list", params: { cwds: [project], forceReload: true } });
      }
      if (message.id !== 2) continue;
      assert.ok(message.result, JSON.stringify(message.error));
      const { skills, errors } = message.result.data[0];
      const found = skills.find((item) => item.name === "grill-with-docs-ui");
      assert.ok(found, JSON.stringify(errors));
      assert.equal(found.enabled, true);
      assert.equal(found.scope, "repo");
      assert.equal(realpathSync.native(found.path), realpathSync.native(join(skill, "SKILL.md")));
      validated = true;
      break;
    }
    assert.ok(validated, "Codex app-server stopped before it reported the installed skill");
  } finally {
    clearTimeout(timer);
    output.close();
  }
} finally {
  child?.stdin.end();
  if (exited) {
    const timer = setTimeout(() => child.kill(), 3000);
    await exited;
    clearTimeout(timer);
  }
  rmSync(project, { recursive: true, force: true });
}

console.log("Codex found and enabled the installed project skill.");
