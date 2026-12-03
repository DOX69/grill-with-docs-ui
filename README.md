# grill-with-docs-ui

A local browser interview for Codex, based on [grill-with-ui](https://github.com/jasonku09/grill-with-ui).
The existing UI presents questions, recommendations, per-question discussion,
and visual prototypes. Matt Pocock’s [grill-with-docs, grilling and domain-modeling](references/mattpocock/UPSTREAM.md)
drive one interview. Codex writes settled vocabulary, context boundaries and
architecture decisions into the target worktree during the interview.

## Install on Windows 11

Use PowerShell on the PC where Codex and the browser run. Install Git for Windows
and Node.js 22 LTS or 24 LTS, then run:

```powershell
node --version
git --version
$skills = Join-Path $HOME '.agents/skills'
$install = Join-Path $skills 'grill-with-docs-ui'
New-Item -ItemType Directory -Force $skills | Out-Null
git clone https://github.com/DOX69/grill-with-docs-ui.git "$install"
```

Open a local Codex project or run `codex` from your work repo. The skill should
appear in `/skills`. No npm install is needed to run it. The same setup works on
macOS and Linux:

```sh
mkdir -p ~/.agents/skills
git clone https://github.com/DOX69/grill-with-docs-ui.git ~/.agents/skills/grill-with-docs-ui
```

For a project-only install, clone under that project's `.agents/skills/`.
To update, run `git -C <skill-directory> pull --ff-only`.

## Use

In a local Codex session opened on the target project:

```
$grill-with-docs-ui <topic you want grilled>
```

The agent opens the page in your browser and prints its URL too, in case no browser
could be opened (a headless or remote machine). Answer by clicking an option (the recommended one is
outlined) or writing free text. A card marked "Pick one or more" takes any number of
options, and each click toggles one. Start a discussion in the right-hand panel; use **Defer** and **Reopen** on a card when
you want to. Staged actions and typed drafts survive a reload. **Send N to Agent** (Ctrl+Enter on Windows, Cmd+Enter on macOS)
ships staged actions together with text left in any question's discussion or the visual
feedback box, including questions you navigated away from. These notes count toward the
Send total and can enable Send on their own; sending clears their boxes. A free-text answer
is sent only once staged (**Stage text** or the same shortcut inside its box): until then it stays in its box,
does not count toward Send, and the footer names the question in a warning. If sending fails, carried notes remain
staged and removable. **Explore deeper** next to a question's title goes to
the agent the moment you click it, and the pros and cons table for that question's options
appears in the discussion panel when the agent is done. The agent answers
threads, writes the tables, records your answers, and adds the next round of questions to
the page.

New questions say how much attention they deserve: an **importance level** (Skim, Check, Decide
carefully, or Your call) with a one-line reason; **Levels** in the header explains them. The
question list puts Decide carefully and Your call first within each round and labels only
those two. Under each option a row of chips rates it on user experience, technical
correctness, risk, and cost (green good, yellow mixed, red poor), so the trade-offs read at
a glance; the agent swaps in its own axes at the start only when those clearly do not fit
the topic. Unrated axes and axes that do not apply show no chip. A Your-call question is
taste, so it shows the agent's **My lean** and no chips. Older questions without a level
show no pill; **Levels** is hidden when no question has a level. Rounds without levels
keep their original order; otherwise, unlevelled questions sort with Check, ties use
natural question-id order, and the default open-question selection follows that order.

**Visualize** in the header asks the agent for one picture of the design so far: an
interactive HTML prototype when the topic is a UI, an architecture or flow diagram
otherwise. When the topic is a change to an existing app, the prototype is drawn inside the
real page it changes, with the app's own look. It appears in place of the question list and
card, with its own feedback thread on the right. Undecided parts are drawn from the
recommendations and marked "assumed"; feedback you add there ships with your next Send and
redraws it; a note that contradicts an answered question reopens that question rather than
silently changing your answer. Ordinary answers and question discussions do not regenerate
the visual or delay the next round. When decisions change what it shows, it is marked
**Out of date**; click **Regenerate** to include the latest decisions. Each requested redraw
has a version number and a one-line change note. **Use subagent** is checked by default:
the agent briefs a subagent so hundreds of lines of markup stay out of the interview's
context. The draw runs in the background, so Send keeps working and the interview goes
on while it is drawn; the header says
Visualizing… (or the strip says regenerating…) until the new version lands. Once the
grilling is done, untick **Use subagent** beside Visualize: the agent then draws inline in
its own turn, which is faster, at the cost of the markup landing in its context and Send
waiting until the draw is done. The choice is remembered per grill across reloads and
is read when the request is sent, including for staged feedback. It applies to Visualize,
Regenerate, feedback, and Finish reconciliation when a visual exists.
The checkbox hides when the grill is finished. Finish reconciles and copies the final
visual next to the design doc as
`docs/<topic>-visual.html`.

**Finish grill** sends at once (after an inline confirm), including the same pending items
as Send; the agent writes the design doc to the path shown in the header (default
`docs/<topic>-design.md` in your project) and stops.

To pick up an unfinished grill, in the same project:

```
$grill-with-docs-ui resume
```

If the agent crashed or was closed, sends you made in the meantime are replayed on resume,
and the page tab you still have open reconnects on its own. Resume does not open a second
tab; if you closed yours, open the URL the agent prints.

An unfinished, reachable page shows **No agent is listening · sends will queue until it
resumes** with a hollow amber dot when listener information confirms inactivity and the
agent is not marked as working. A send then reads **Sent #N · queued until an agent listens**.
The warning is hidden when listener information is unavailable; its absence alone does not
guarantee that an agent is listening.

### What gets written during the interview

| File | Trigger |
| --- | --- |
| `GLOSSARY.md` | A term settles. With several contexts, the corresponding linked glossary gets the term. |
| `GLOSSARY-MAP.md` | An established multi-context structure, path, or relationship changes. |
| `docs/adr/NNNN-topic.md` | A decision is costly to reverse, surprising without context, and reflects a real trade-off. Context-specific decisions may live under that context's `docs/adr/`. |
| `docs/<topic>-design.md` | Finish writes the design recap and links to the applicable documents. A visual, if present, is exported alongside it. |

Example for a dbt and Snowflake project. Start in your repo with
`$grill-with-docs-ui Cadre les écritures tardives et les corrections après clôture dans le modèle Finance dbt`.
Codex checks models and documentation to discover the existing grain and
business vocabulary, then asks the questions that require your judgment.
Once you confirm what a *période clôturée* means, check the glossary in your
worktree before finishing the interview. A cross-context Finance → Reporting
relationship belongs in the map if the contexts and relationship are confirmed.
You can review the changes with `git status` and `git diff`.

## Local operation

- The page server binds to `127.0.0.1` only, validates browser origins on writes and uses a sandboxed, network-restricted policy for visual previews.
- The browser sends interview events. Codex applies document edits through a local CLI in your worktree. The server has no HTTP endpoint for writing project files.
- Use a **local Codex session**. A remote Codex environment has a different loopback interface. The UI has no hosted backend or direct model integration. Your Codex session uses its configured model and your organisation's Codex settings for project context.
- Server and session files live under `~/.grill-with-docs-ui/` or the directory set by `GRILL_HOME`. They include your answers and are stored as local JSON and text. Git worktrees each get their own sessions.
- The Codex turn stays active while it listens. If the turn or terminal stops, an open page can queue replies. Run `$grill-with-docs-ui resume` in the same worktree. The URL is printed on startup if the browser opener fails.

## Tests

```powershell
node --test test/*.test.mjs
npm install --no-save @playwright/test@1.65.2
npx playwright install chromium
node test/page.e2e.mjs
node test/manual-visual.e2e.mjs
node test/subagent-toggle.e2e.mjs
node test/listener.e2e.mjs
node test/documents.e2e.mjs
```

The browser suite uses a disposable workspace and a simulated Codex turn.
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can point at an existing Chromium binary.
See [SKILL.md](SKILL.md) for the browser-to-Codex protocol and document patches.
