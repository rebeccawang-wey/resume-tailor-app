# Resume Tailor

Local, single-user app for tailoring a resume per job posting from a library of bullet variants. Full spec: `SPEC.md` (build one phase at a time and stop after each for testing). All four phases are done: 1 (data + preview), 2 (editor), 3 (library + tags), 4 (job posting + tracking).

## Commands

- `npm run dev`: API (Express, port 5174, `tsx watch`) + Vite (port 5173, proxies `/api`). Open http://localhost:5173
- `npm test`: Vitest (`src/**/*.test.ts`)
- `npm run typecheck`: `tsc --noEmit`
- `npm run seed`: writes the fictional sample resume (Alex Morgan) into an empty `data/`; refuses to overwrite an existing `data/library.json`
- `WEB_PORT=5273 API_PORT=5274 npm run dev`: run a second copy on other ports

Node comes from Homebrew (`/opt/homebrew/bin`). The shell is macOS bash 3.2, so keep shell commands simple.

## Layout

- `src/types.ts`: zod schemas are the single source of truth; TS types are `z.infer`'d from them. Change the schema, never hand-write a parallel type.
- `src/lib/resolve.ts`: `resolve(library, version) -> ResolvedResume`. Pure; used by both the preview and the export.
- `src/lib/format.ts`: date formatting (e.g. "Dec. 2025 - Present") and `**bold**` parsing.
- `src/lib/defaultVersion.ts`: builds a version with every entry included and each point's first variant.
- `server/storage.ts`: validated reads, atomic writes (temp file + rename), last 20 backups per file in `data/.backups/`.
- `src/lib/versionOps.ts`: pure edit operations on versions and the library (toggle, reorder, select/add variants, add points, duplicate). They mutate their argument, so call them inside immer `produce` (the store does). Tested in `versionOps.test.ts`.
- `src/lib/libraryOps.ts`: Phase 3 library edits (tags, notes, delete variant, archive, merge points, add/update entries), usage counts, and filter matching (`variantMatches`, `allTags`). Tested in `libraryOps.test.ts`.
- `src/lib/keywords.ts`: job-posting keyword extraction (`extractKeywords`), coverage check against the resolved resume (`makeCoverageCheck`, `resumeText`), and per-version chip edits (`versionKeywords`). Tested in `keywords.test.ts`.
- `src/lib/plainText.ts`: `toPlainText(ResolvedResume)` for the "Copy text" button.
- `src/lib/measure.ts`: canvas-based line estimate for a bullet (matches the rendered preview).
- `src/lib/exportPdf.ts`: PDF file name (`First_Last_Resume_<Company>`) and `window.print()`.
- `src/store/useStore.ts`: Zustand store. `doc = { library, versions, currentId }`. All edits go through `change()` / `changeVersion()`, which push undo history. Autosave runs 500 ms after the last change and PUTs only what changed (compared by reference with `saved`); versions removed from `doc` are DELETEd.
- `src/components/editor/`: left panel (`EditorPanel` tabs + version details, `FilterBar` tag/text filter shared by both tabs, `EditTab` sections/entries/skills, `PointList` points, variant switcher, inline editing, shared-variant dialog, `LibraryTab` browse/edit everything).
- `src/components/TopBar.tsx`: version picker, New/Duplicate dialog, Mark submitted dialog, Applications toggle, undo/redo, save indicator.
- `src/components/ApplicationLog.tsx`: list of all versions (status filter, sortable by date/name/company); `view: "log"` in the store replaces the editor/preview split.
- `src/components/editor/JobTab.tsx`: posting textarea + covered/missing keyword chips.
- `src/components/preview/`: `ResumeTemplate` (pure HTML from `ResolvedResume` + `StyleSettings`), `resume.css`, `PreviewPane` (true-size page, zoom, page counter, dashed page breaks, and a hidden `#print-root` copy that is what actually prints).
- `data/library.json`, `data/versions/<id>.json`: the user's resume data. The repo ships a fictional sample (from `scripts/seed.ts`); users replace it with their own. Edit carefully; it is meant to be backed up with git. `src/lib/__fixtures__/library.json` is a frozen copy of the sample that the tests use, so changing the sample does not break tests.

## Data-model rules

- Library = what was done (rarely changes). Version = how it's presented for one job (ids + order only).
- **Versions reference the library; they never copy text.** Editing a variant updates every version that uses it.
- **Submitted versions are frozen:** `resolve()` returns `version.snapshot` when `status === "submitted"`.
- IDs are nanoid strings, never array positions. Version ids must match `[A-Za-z0-9_-]{1,64}` (they are filenames).
- Entry → Point → Variant. A version picks **one variant per point**. Point `label` is editor-only and never rendered.
- Archived points are hidden in the editor but still resolve for versions that use them.
- A missing variant id falls back to the point's first variant. Missing point or entry ids are skipped.
- Variant text supports `**bold**` only.
- Section kinds:
  - `entries`: entries with bullets, formatted by `entryLayout`:
    - `education`: org / location, then title / dates
    - `project`: org / dates, then italic "title | subtitle"
    - `role`: "**title** | org" / dates
  - `paragraph`: points directly on the section, one sentence each; the selected sentences are joined into one paragraph (used for Profile). The selection lives in `version.paragraphs`.
  - `skills`: renders `library.skills` groups as `label: a, b, c`, in `version.skills` order.
- Entry dates: `dateLabel` (free text) overrides `start`/`end` (`YYYY-MM` or `"present"`).
- Sections a version leaves out of `layout.sectionOrder`, and sections with nothing selected, are not rendered.
- Blank variant text renders nothing (a just-added variant is blank until written).
- Editing a variant that other **draft** versions use asks "Update everywhere" or "Save as new variant" (the new variant goes right after the old one; only the current version switches). Submitted versions don't count, since they render from their snapshot.
- Submitted versions are read-only in the editor (`changeVersion` is a no-op for them).
- Tags are normalized to lowercase-with-dashes (`normTag`). A variant matches the filter when it has **all** filter tags and the search text appears in its text, tags or point label. Filtering only highlights/dims in the Edit tab (never changes selections); the Library tab hides non-matching content.
- Archived points are hidden from the Edit tab (even if selected) but still render in versions that use them; the Edit tab shows a note when that happens.
- Merging is only allowed within one entry or paragraph section. The source's variants move to the end of the target; versions that selected the source select the target with the same wording, or keep the target's wording if they had both.
- Deleting a variant switches versions that used it to the point's first remaining variant. A point's last variant can't be deleted.
- Library-tab text edits update every version (no "save as new" prompt there); the prompt is only on the Edit tab.
- **Keywords:** non-stop words and two-word phrases, merged by a light plural stem; phrases need 2+ occurrences unless they match a tag; tag matches are always kept; top 30 by frequency. "Covered" means the term appears (whole words, plural- and hyphen-insensitive) in the selected bullets, profile or skills, never headings. The version stores only `jobDescription` and `keywords: { added, removed }`; the auto list is recomputed from the text. Clicking a chip sets the Edit tab's text filter to that term.
- **Submitting** stores `submittedAt` and `snapshot` (a `structuredClone` of `resolve()` at that moment). Undo reverts it. Duplicating a version clears status, snapshot, `jobDescription` and `keywords`.
- **Short-wrap marker:** a bullet that wraps with 1-3 words on its last line (from `estimateLines().lastLineWords`) gets an amber "↵ n words on last line" tag in the editor.
- The app saves the whole library on any library change, so hand edits to `library.json` made while the app is open can be overwritten. Reload the page after editing files by hand.

## Rendering rules

- The preview and the PDF must come from the same HTML/CSS. `resume.css` uses only physical units (pt/in); style settings arrive as CSS variables.
- Font: self-hosted Carlito via `@fontsource/carlito`; no web-font requests.
- The defaults (Carlito 9.5pt, line height 1.22, 0.6in margins, US Letter) were calibrated against a real one-page resume PDF to within ~0.02in, so don't change spacing casually; if you do, check that it still fits on one page.
- Rendered text must stay real, selectable text (for ATS). Don't use `position: absolute/relative` inside the template: Chrome paints positioned boxes last, which scrambles the PDF's text order.
- Top padding is `margin - 0.15in` (`TOP_TRIM_IN`), matching that reference resume. `pageMetrics()` gives the usable height per page; the preview's page counter and break lines use it.
- Print: `@page { margin: 0 }` (keeps the browser's header/footer off); the template's padding is the margin and repeats on overflow pages via `box-decoration-break: clone`.
- To check print output without a dialog: `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-pdf-header-footer --virtual-time-budget=8000 --print-to-pdf=out.pdf http://localhost:5173/` (use a scratch `--user-data-dir`).

## Conventions

- Add a Vitest test for any change to `resolve()`, `format.ts`, `versionOps.ts` or keyword logic.
- Validate with zod at every boundary (server read/write, client fetch) and report errors with the file and field path (`formatZodError`).
- Editor UI: Tailwind; drag and drop via the `SortableList` wrapper in `src/components/ui.tsx` (dnd-kit; only the handle starts a drag). Dialogs use `Modal` (portaled to body).
- Keyboard: ⌘/Ctrl+Z undo, ⇧⌘Z / Ctrl+Y redo (not while typing in a field), ⌘S save now, ⌘P export PDF, ↑/↓ on a focused point row cycles its variants.
- Click-to-jump: the template marks bullets/sentences with `data-point-id` and entry headings with `data-entry-id`; `PreviewPane` turns clicks into `jumpTo()`, and the editor blocks open, scroll and flash in response (then `clearJump()`). UI state (`tab`, `filter`, `jump`) lives in the store but is neither saved nor undoable.
- Editing `useStore.ts` or a module it imports while the dev server runs can leave the page on "Loading…" after hot reload (the store is re-created but `load()` isn't re-run). Reload the page.
- When testing in the browser against the user's running server, back up `data/` first and restore it afterwards; autosave writes test edits to their real files.
