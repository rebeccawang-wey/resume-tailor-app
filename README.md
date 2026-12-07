# Resume Tailor

A local, single-user app for making a tailored resume for each job posting. Every bullet you've ever written lives in one library; each job gets a cheap "version" that picks which bullets and wordings to show. You get a live preview that matches the exported PDF line for line.

All data stays in plain JSON files in `data/` on your computer. Nothing is sent anywhere.

The repo ships with a **fictional sample resume** (Alex Morgan) so you can try every feature straight away, then replace it with your own.

## Setup

Requires [Node.js](https://nodejs.org) 20 or newer (on macOS: `brew install node`).

```bash
git clone <this repo's URL> resume-tailor
cd resume-tailor
npm install
npm run dev
```

Open http://localhost:5173. Press Ctrl+C in the terminal to stop it.

`npm run dev` starts two things: a small API server on port 5174 that reads and writes `data/`, and the web app on port 5173. To use other ports: `WEB_PORT=5273 API_PORT=5274 npm run dev`.

## Making it yours

1. Open the **Library** tab and edit the sample: click any wording to rewrite it, use **Edit details** on each entry for titles, dates and locations, **+ entry** / **+ point** to add, and **Archive** to hide what you don't need.
2. Change your name and contact line in `data/library.json` (the `header` block), then reload the page. Skill groups are also edited there.
3. Keep your data private. If you put your copy on GitHub, use a **private** repository, since `data/` will hold your contact details.

Prefer to start from scratch? Edit `scripts/seed.ts`, delete the `data/` folder, and run `npm run seed`.

## Using it

1. **Pick or make a version.** Use the version picker at the top. **Duplicate** copies the open version; **+ New** starts from any version or from "everything included".
2. **Tailor it on the Edit tab.**
   - Tick sections, entries and bullets on or off.
   - Switch wordings with **v1 of 2 ▾**, or focus a bullet and press ↑/↓.
   - Click a bullet's text to edit it. Use `**double asterisks**` for bold.
   - Drag the ⠿ handles to reorder.
   - Watch the page counter: it turns amber when you run past one page. An amber "↵ n words on last line" tag marks the cheapest bullets to trim.
3. **Check the posting.** Paste it into the **Job posting** tab to see which keywords your resume covers and which are missing. Click a keyword to find wordings that mention it.
4. **Export.** Click **PDF** (or ⌘P). In the print dialog, keep Margins on "Default" or "None" and Scale at 100%. **Copy text** copies a plain-text version for job portals.
5. **Mark submitted** once you've sent it. That freezes the version exactly as sent; later library edits won't change it. **Applications** lists every version with its status and date.

The **Library** tab is where you manage everything you've written: add wordings and tags, archive or merge points, and edit entry details.

Clicking any bullet or heading in the preview jumps to it in the editor.

### Keyboard shortcuts

| Keys | Action |
| --- | --- |
| ⌘Z / ⇧⌘Z | Undo / redo |
| ⌘S | Save now (it also autosaves) |
| ⌘P | Export PDF |
| ↑ / ↓ on a focused bullet | Switch wording |

On Windows/Linux use Ctrl instead of ⌘.

## Your data

- `data/library.json`: everything you've written (header, sections, entries, points, wordings, skills).
- `data/versions/*.json`: one file per tailored resume.
- `data/.backups/`: the last 20 copies of each file, kept automatically and not committed to git.

Changes save automatically about half a second after you stop editing. Commit `data/` to git to back it up.

If you edit the JSON files by hand, do it while the app isn't open in a browser tab (or reload the tab afterwards), otherwise the app may save its older copy over your edit. A file with a mistake in it shows an error naming the file and field rather than a blank page.

## Resume layout

The template is a clean one-page layout in Carlito (a free font metrically compatible with Calibri), 9.5 pt, 0.6 in margins, US Letter: name and contact line centred, section headings with a rule, organization and dates on one line, and bullets with a hanging indent. It renders as real, selectable text so applicant tracking systems can read the PDF. Styles live in `src/components/preview/resume.css`.

## Development

```bash
npm test            # Vitest: resolve(), editing operations, keywords, plain text
npm run typecheck   # TypeScript
```

Stack: React + TypeScript + Vite, Tailwind, Zustand, dnd-kit, zod, and an Express server. See [CLAUDE.md](CLAUDE.md) for the data-model rules and code layout, and [SPEC.md](SPEC.md) for the original build spec.

## License

MIT. See [LICENSE](LICENSE).
