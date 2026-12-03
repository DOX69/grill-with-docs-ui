import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";

const { chromium } = await import(process.env.PLAYWRIGHT_PKG || "@playwright/test");
const server = fileURLToPath(new URL("../server.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "grill browser docs é "));
const cwd = join(root, "workspace");
mkdirSync(cwd);
const env = { ...process.env, GRILL_HOME: join(root, "grill home") };
const run = (args, input) => execFileSync(process.execPath, [server, ...args], { cwd, env, input, encoding: "utf8" }).trim();
const { session } = JSON.parse(run(["new", "--topic", "Finance close"]));
const patch = (doc) => JSON.parse(run(["patch", "--session", session], JSON.stringify(doc)));

patch({
  agent: { status: "waiting" },
  questions: [{
    id: "q1", round: 1, title: "When is the accounting period closed?",
    options: [{ k: "A", text: "When Finance approves it" }, { k: "B", text: "At midnight" }],
    rec: { option: "A", why: "Approval lets Finance resolve outstanding entries." },
  }],
});
const child = spawn(process.execPath, [server, "serve", "--session", session], { cwd, env, stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  const [first] = await once(child.stdout, "data");
  const { url } = JSON.parse(first.toString().split("\n")[0]);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator(".opt.rec").click();
  assert.equal(existsSync(join(cwd, "GLOSSARY.md")), false);
  const response = page.waitForResponse((res) => new URL(res.url()).pathname === "/send" && res.ok());
  await page.locator("#send").click();
  const { seq } = await (await response).json();
  const event = JSON.parse(run(["wait", "--session", session, "--after", "0", "--timeout", "3"]));
  assert.equal(event.seq, seq);
  assert.equal(event.actions[0].type, "answer");
  assert.equal(event.actions[0].option, "A");

  const glossary = "# Finance\n\n## Language\n\n**Closed Period**:\nAn accounting period approved by Finance.\n";
  patch({
    agent: { handled: seq, status: "waiting" },
    terms: [{ term: "Closed Period", def: "An accounting period approved by Finance." }],
    questions: [{ id: "q1", answer: { kind: "accept", option: "A" }, status: "answered" }],
    documents: [{ path: "GLOSSARY.md", create: glossary }],
  });
  await page.locator(".item .mark.answered").waitFor();
  assert.equal(readFileSync(join(cwd, "GLOSSARY.md"), "utf8"), glossary);
  assert.equal(run(["pending", "--session", session]), "");
  assert.equal(existsSync(join(cwd, "docs")), false);
  console.log("documents e2e: browser Send persisted the glossary before Finish");
} finally {
  await browser?.close();
  if (child.exitCode === null && child.signalCode === null) {
    const stopped = once(child, "exit");
    child.kill();
    await stopped;
  }
  rmSync(root, { recursive: true, force: true });
}
