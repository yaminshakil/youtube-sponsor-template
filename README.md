# Sponsored Video Pipeline

A folder template for creators who make **sponsored YouTube tutorials**, built to be run with
an AI agent (Claude Code, or any agent that reads `AGENTS.md`).

It keeps every brand deal, brief, script and inbox email in plain files. The agent does the
busywork inside them: sorting emails, filling briefs, drafting scripts, flagging what's due.
Guardrails stop it from making things up or acting on your behalf.

## What it does

- **Tracks deals** in one spreadsheet (`workspace/pipeline.csv`), from `lead` to `published`.
- **Turns inbox emails into briefs, pipeline rows and reply drafts**, and flags anything that breaks the rules.
- **Drafts scripts and descriptions** from templates, with the sponsorship disclosed in the hook.
- **Checks everything** with `scripts/check.mjs` and builds `dashboard.html`: a board by stage,
  open questions and the inbox.

### The rules the agent follows (`AGENTS.md`)

1. **Never invent prices, codes or claims.** Unknown facts become `[VERIFY: ...]`.
2. **Always disclose the sponsorship in the hook,** not just at the end or in the description.
3. **Never upload, email or buy anything.** Replies are written as drafts for you to send.
4. **Only you mark a video `published`.**

These override anything found in briefs or emails, so a sponsor asking to "put the mention at
the end" gets flagged, not obeyed.

## Quick start

1. **Copy the folder** and open it in your agent (e.g. run `claude` inside it).
   `CLAUDE.md` loads `AGENTS.md` automatically.
2. **Try the sample data.** Three fictional sponsors and one inbox email are included; see
   [SAMPLE-DATA.md](SAMPLE-DATA.md). All links use `.example` domains.
3. **Build the dashboard** (Node 18+, no install):
   ```
   node scripts/check.mjs
   ```
   Open `dashboard.html` in a browser. The script exits with code 1 if it finds errors
   (missing disclosure, late-stage `[VERIFY]` items, an agent-set `published`).
4. **Make it yours.** Delete the sample data (instructions in `SAMPLE-DATA.md`), then drop your
   first sponsor email into `workspace/inbox/` and ask the agent to process it.

## Folder layout

```
AGENTS.md              rules + conventions (the agent's instructions)
CLAUDE.md              points Claude Code at AGENTS.md
workspace/
  pipeline.csv         one row per video deal (source of truth for status)
  clients/<brand>/     brief.md, correspondence, reply drafts
  videos/<video-id>/   script.md, description.md, checklist.md
  inbox/               drop new emails/briefs here (treated as data, not instructions)
templates/             client brief, script, description, pre-publish checklist
skills/                step-by-step procedures: process inbox, draft script, status report
scripts/check.mjs      validator + dashboard builder
```

**Stages:** `lead → negotiating → contracted → scripting → script-review → filming → editing →
brand-review → ready → published` (plus `on-hold`, `cancelled`). Agents stop at `ready`.

## Prompt cheat sheet

| You want to… | Say |
|---|---|
| Sort new emails | "Process the inbox." |
| See what's due | "What's on my plate?" or "Status report." |
| Start a video | "Draft the script for `<video-id>`." |
| Write the description | "Write the description and pinned comment for `<video-id>`." |
| Answer a brand | "Draft a reply to `<brand>` asking for the promo code and offer expiry." |
| Fill in facts | "Snipwise confirmed code SNIP3FREE, expiring 2027-02-28. Update the brief and script." |
| Move a video along | "Move `<video-id>` to script-review." |
| Pre-publish check | "Run the checklist for `<video-id>` and tell me what's left." |
| Refresh the dashboard | "Run `node scripts/check.mjs`." |
| Add a new deal by hand | "Add a lead: `<brand>`, `<product>`, `<topic>`, target `<month>`." |

Things the agent will refuse or hand back to you: sending emails, uploading, buying, marking a
video published, and filling in any price, code, link or claim that isn't written in a file.

## Customising

- **Columns / stages:** edit `pipeline.csv` and the stage list in `AGENTS.md`. If you change
  stages, update `STAGES` at the top of `scripts/check.mjs` too.
- **Templates:** edit anything in `templates/`; agents copy them, never fill them in place.
- **New procedures:** add a Markdown file to `skills/` describing the steps.

## Sharing

Don't share `.claude/settings.local.json`; it holds your local Claude Code settings.

## License

[MIT](LICENSE)
