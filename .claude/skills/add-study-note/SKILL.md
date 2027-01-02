---
name: add-study-note
description: Add, write, or preview an interactive "Study Note" blog post for the alexdruso.github.io Astro site. Use when asked to create a new study note / interactive explainer, scaffold a note under docs/src/notes, or render/screenshot a note to check it in light and dark mode before pushing.
---

A Study Note is a standalone interactive HTML page (`docs/src/notes/YYYY-MM-DD-slug.html`)
with embedded SVG/canvas demos and vanilla JS, sharing one Prussian-blue design system.
Authoring one = write the HTML following the design rules, then **render it in a real
browser and look at it in both light and dark** — that visual check is the whole point
and the only reliable verification. The harness is
`.claude/skills/add-study-note/driver.mjs`: it builds the site and screenshots a note
(light + dark) with headless Chrome.

All paths below are relative to the repo root (`/home/user/Alexdruso.github.io`).

## Read this first (authoring rules)

`docs/src/notes/CLAUDE.md` is the **authoritative** design-system and voice guide for study
notes and takes precedence for anything under `docs/src/notes/`. Read it before writing.
Key non-negotiables it enforces:

- Wrap the body in `<div class="study-note"> … </div>` (theming + CSS scoping break
  without the wrapper). The shared styles come from `docs/src/styles/study-note.css`,
  which the layout adds; notes contain no templating (plain HTML/CSS/JS only).
- Use the `--sn-*` design tokens; **never** hardcode brand colors or use the old
  purple/blue palette.
- JS-drawn SVG/canvas must read tokens at runtime (`StudyNote.reader`) and redraw on
  theme toggle (`StudyNote.onThemeChange`); both come from the shared runtime
  `docs/src/scripts/study-note.js`, which the note layout loads.
- Concept-first voice; front matter has `categories` and an `excerpt` (shown on the index).

`.claude/skills/add-study-note/template.html` is a minimal, conventions-correct starting
scaffold (front matter + `.study-note` wrapper + one slider demo + one adaptive SVG chart
with the theme-change redraw). Copy it as your starting point.

## Research and fact-check first (deep-research)

These are study notes — the math and claims must be **correct**. Before writing, gather
and verify the content with the `deep-research` skill so the note rests on cited sources,
not recollection:

```
/deep-research <the note's topic, e.g. "Shannon entropy: definition, the −Σ p log p
formula, why log base 2 gives bits, and the average-surprise interpretation">
```

Use it to: confirm definitions and formulas, pin down constants/edge cases, sanity-check
the worked example's numbers, and surface the standard framing. Fold the verified facts
(and keep the key sources for your own reference) into the prose and the interactive demos.
The voice stays concept-first per `docs/src/notes/CLAUDE.md` — research informs accuracy, it
doesn't turn the note into a literature review.

## Prerequisites

Site build deps (Node 22.23+):

```bash
cd docs && npm ci
```

Headless Chrome for the preview harness (one-time; lands in `~/.cache/puppeteer`):

```bash
npx -y puppeteer browsers install chrome-headless-shell
```

Driver's Node deps (puppeteer-core), installed into the skill dir:

```bash
cd .claude/skills/add-study-note && npm install
```

## Write the note

Slug rule: filename is `YYYY-MM-DD-slug.html`; the live URL is `/slug/`, so the slug for
the driver is the filename minus the date prefix and `.html`.

```bash
# from repo root — start from the scaffold, then edit the front matter + body
cp .claude/skills/add-study-note/template.html docs/src/notes/2026-06-23-my-topic.html
```

Then edit `title`, `date`, `categories`, `excerpt`, and replace the body with your content,
following `docs/src/notes/CLAUDE.md`.

## Preview (agent path — build + screenshot)

```bash
node .claude/skills/add-study-note/driver.mjs my-topic
```

This builds the site and writes three PNGs to
`.claude/skills/add-study-note/screenshots/`:

| file | what it shows |
|---|---|
| `my-topic-light.png` | the note in light mode (full page) |
| `my-topic-dark.png`  | the note in dark mode (full page) |
| `index-light.png`    | the `/study-notes/` index — confirm the new note appears with its excerpt |

**Look at all three.** Verify: demos render, the curve/chart uses the blue accent, dark
mode is dark (not a light page on a dark frame), and the note is listed on the index.
Re-run after edits; pass `--no-build` to re-screenshot without rebuilding.

## Link-preview card

Links to a note on X, LinkedIn or chat apps show `docs/static/images/cards/<slug>.jpg`, built from
the note's title and its thumbnail sketch on `/study-notes/`. Add the sketch first (the `sketches`
map in `docs/src/pages/study-notes.astro`), then make the card, look at it and commit it:

```bash
(cd docs && npm run build) && node .claude/skills/add-study-note/cards.mjs my-topic   # no slug: every note
```

Run it again when the title or sketch changes. `CHROME_PATH` picks another Chrome.

## Preview (human path)

```bash
cd docs && npm run dev   # → http://localhost:4321/, reloads on save
```

Useless in this headless container (no display), but it's the live-reload loop a human
uses locally. Toggle the theme with the button in the header.

## Gotchas

- **The date prefix is stripped from the URL.** A file `2026-06-23-foo.html` builds to
  `docs/dist/foo/` and serves at `/foo/`. Pass the *slug* (`foo`), not the filename, to
  the driver.
- **Notes are date-sorted, newest first** (ties broken by filename, descending). A `date`
  in the future still publishes and sorts to the top of the index.
- **No templating inside a note.** The body is emitted verbatim, so `{`, `}` and `<script>`
  are safe, but there is also no `{{ ... }}` / `{% ... %}`: write links as plain root-relative
  URLs (`/self-attention/`).
- **Theme is applied via `body.dark-theme`** (toggle button + localStorage). The driver
  forces dark by adding that class directly, then waits ~600ms for the theme-change
  redraw — if your chart ignores the token-reread pattern, the dark screenshot will reveal
  hardcoded colors.
- **`screenshots/` and `node_modules/` are gitignored** in the skill dir — they're
  regenerated artifacts, not committed.

## Troubleshooting

- **`✗ dist/<slug>/index.html not found`**: wrong slug or the note failed to build. The
  error prints the list of built post slugs — match against it.
- **`front-matter "date" must be a YYYY-MM-DD date`**: the note's `date:` is malformed.
  Set it to a real `YYYY-MM-DD` (the template ships with a `2026-01-01` placeholder you must
  change). A single bad note aborts the whole build, as does a missing `title`/`excerpt`.
- **`✗ chrome-headless-shell not found`**: run the `npx … puppeteer browsers install`
  line above.
- **`Cannot find package 'puppeteer-core'`**: run `npm install` in
  `.claude/skills/add-study-note`.
