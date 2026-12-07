# Resume Tailor — Build Spec for Claude Code

*The original build spec this app was made from, kept for reference. Personal examples have been replaced with generic ones.*

## How to use this spec with Claude Code

Save this doc as `SPEC.md` in an empty project folder, open Claude Code there, and start with the prompt below. Build one phase at a time so each step can be checked before the next.

```
Read SPEC.md fully. Before writing code, ask me any clarifying
questions, then propose a file structure. Build Phase 1 only.
When done, tell me how to run it and what to test.
```

Also give Claude Code your current resume (PDF or Word) so it can create the seed data in Phase 1, rather than you typing it in by hand.

Once Phase 1 runs, ask Claude Code to write a short `CLAUDE.md` with the run commands and the data-model rules. That keeps later sessions consistent.

## Problem and goals

Resume Tailor is a local, single-user app for building a tailored resume for each job posting from a stored library of bullet points. Pick bullets on the left, see the finished resume on the right, and export a PDF.

**The problem.** My education, experiences and skills rarely change between applications. What changes is the bullet text under each experience and which points come first. Today that means copying bullets between Word files and losing track of which version went to which employer.

**Goals**

- Store every bullet I have ever written for each experience, grouped so I can see the different wordings of the same achievement.
- Make a new tailored resume in under 5 minutes by duplicating an existing one and swapping bullets.
- Show a live, accurate preview that matches the exported PDF exactly.
- Warn me when the resume runs past one page.
- Keep a record of which resume version I sent to which company and role.
- Keep all data in plain files on my own computer that I can back up with git.

**Non-goals for v1:** multiple users, logins, cloud hosting, and AI-written bullets. These are covered under Out of scope.

## Core concepts: library, points, variants, versions

The app separates **what I have done** (the library, which rarely changes) from **how I present it for one job** (a version, which is cheap to make). Everything else follows from this split.

| Concept | What it is | Example |
| --- | --- | --- |
| Library | The master store of all resume content: header, sections, entries, points, variants, skills | Everything I have ever written |
| Section | A resume heading, ordered per version | Education, Experience, Projects, Leadership, Skills |
| Entry | One item in a section, with fixed facts: organization, title, location, dates | "Teaching Assistant, Introductory Statistics, Lakeshore University, Sep 2025 – Present" |
| Point | One achievement or duty under an entry. It holds one or more variants | "Ran tutorials and marked assignments" |
| Variant | One specific wording of a point, with tags | A quantitative wording vs. a communication-focused wording of the same point |
| Version | One tailored resume: which sections, entries, points and variants to use, and in what order | "Example Corp – Data Analyst Intern, Summer 2027" |

**Why points and variants, not a flat list of bullets.** Most rewording is the same achievement told for a different reader. Grouping variants under a point means I pick *one wording per achievement*, the app cannot accidentally show two versions of the same point, and I can see at a glance which wordings exist.

**Tags.** Each variant carries free-form tags such as `risk`, `python`, `leadership`, `client-facing`, `quant`. Tags drive filtering and job-description matching.

**Versions reference the library; they do not copy it.** A version stores IDs and order only. If I fix a typo in a variant, every version that uses it updates. Submitted versions are the exception: they are frozen (see Key behaviours).

## Data model

Two kinds of file hold all data: one `library.json` and one file per version in `versions/`. Use TypeScript types as the single source of truth, and validate files with zod when they load. IDs are short random strings (e.g. nanoid), never array positions.

```ts
// data/library.json
type Library = {
  header: {
    name: string;
    contacts: { label: string; value: string; url?: string }[]; // email, phone, LinkedIn, GitHub
  };
  sections: Section[];
  skills: SkillGroup[];
};

type Section = {
  id: string;
  title: string;               // "Experience"
  kind: "entries" | "skills";
  entries: Entry[];
};

type Entry = {
  id: string;
  org: string;                 // "Lakeshore University"
  title: string;               // "Teaching Assistant, Introductory Statistics"
  location?: string;
  start: string;               // "2025-12"
  end: string | "present";
  subtitle?: string;           // e.g. degree details, GPA
  points: Point[];
};

type Point = {
  id: string;
  label: string;               // short name shown in the editor, never on the resume
  variants: Variant[];
  archived?: boolean;
};

type Variant = {
  id: string;
  text: string;                // supports **bold** only
  tags: string[];
  createdAt: string;
  updatedAt: string;
  note?: string;               // e.g. "wrote for quant roles"
};

type SkillGroup = { id: string; label: string; items: { id: string; text: string; tags: string[] }[] };
```

```ts
// data/versions/<id>.json
type Version = {
  id: string;
  name: string;                // "Example Corp – Data Analyst Intern"
  company?: string;
  role?: string;
  jobDescription?: string;     // pasted posting text
  status: "draft" | "submitted";
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
  layout: { sectionOrder: string[] };      // section ids
  entries: {
    entryId: string;
    included: boolean;
    order: number;
    points: { pointId: string; variantId: string; order: number }[]; // only selected points
  }[];
  skills: { groupId: string; itemIds: string[] }[];
  style: StyleSettings;
  snapshot?: ResolvedResume;   // filled when status = submitted
};

type StyleSettings = {
  fontFamily: string; fontSizePt: number;   // body 10–11.5 pt
  marginIn: number; lineHeight: number; pageSize: "Letter" | "A4";
};
```

`ResolvedResume` is the fully rendered content (header, sections, entries, final bullet text) with no IDs to look up. A single pure function `resolve(library, version): ResolvedResume` produces it, and both the preview and the export use it.

## UI layout: left editor, right preview

One screen, split into a resizable left editor (about 45%) and right preview (about 55%), with a slim top bar. The wireframe is plain text on purpose, so it survives export to `SPEC.md`.

```
+-----------------------------------------------------------------------------+
| [Version: Example Corp v]       [+ New] [Duplicate] [Mark submitted]  Saved |
+---------------------------------------+-------------------------------------+
| [Edit] [Job posting] [Library]        |  Page 1 of 1   [-] 100% [+] [PDF]   |
| Filter tags: (risk x) (python x) [+]  |                                     |
| Search bullets...                     |   ALEX MORGAN                       |
|                                       |   email | phone | LinkedIn          |
| v EXPERIENCE                    [=]   |   ------------------------------    |
|   [x] TA, Intro Statistics      [=]   |   EXPERIENCE                        |
|       [x] Tutorials  (v2 of 3) [v]    |   Teaching Assistant ... 2025-Pres  |
|           "Led weekly tutorials..."   |   - Led weekly tutorials for ...    |
|           142 chars | 2 lines         |   - Built Excel models ...          |
|       [ ] Grading    (v1 of 2) [v]    |                                     |
|       [x] Excel models (v1)    [v]    |   PROJECTS                          |
|       [+ point]                       |   ...                               |
|   [ ] Treasurer, Invest. Club   [=]   |                                     |
| > PROJECTS                      [=]   |  - - - - page break - - - - - - -   |
| > EDUCATION                     [=]   |                                     |
| > SKILLS                        [=]   |                                     |
+---------------------------------------+-------------------------------------+
```

**Top bar:** version picker (searchable, shows company, role, status), New, Duplicate, Mark submitted, and a save indicator.

**Left panel, three tabs**

- **Edit** (default): sections as collapsible groups, drag to reorder sections and entries. Each entry has an include checkbox. Under it, each point shows an include checkbox, its label, a variant switcher ("v2 of 3" with a dropdown listing every variant's first line and tags), and the chosen text. Clicking the text edits it inline. Show character count and estimated rendered line count under the text. Drag handles reorder points.
- **Job posting:** a text box to paste the posting, plus a keyword panel (see Key behaviours).
- **Library:** a browse-and-edit view of all entries, points and variants, including ones not used in the current version. Add, rename, archive, merge points; add or delete variants; edit tags.

**Right panel:** the rendered resume at true page size, a zoom control, a page counter, a dashed line at each page break, and an export button. Clicking a bullet in the preview scrolls the left panel to that point and highlights it.

Keyboard shortcuts: up/down arrows on a focused point cycle its variants; Cmd/Ctrl+S forces a save; Cmd/Ctrl+P exports.

## Key behaviours and workflows

**Editing a variant that other versions use.** When I edit variant text inline and other versions use the same variant, show a small choice before saving: *Update everywhere (used in N versions)* or *Save as new variant* (keeps the old one; this version switches to the new one). If no other version uses it, just save.

**Adding content from the Edit tab.** "+ variant" under a point adds a blank variant and selects it. "+ point" under an entry adds a point with one variant. New content goes into the library straight away, so it is available to every version.

**New version.** "Duplicate" copies the current version's selections under a new name. "New" starts from a chosen base version, or from a default where every entry is included with each point's first variant.

**Submitted versions are frozen.** "Mark submitted" stores `submittedAt` and a `snapshot` of the resolved resume. A submitted version renders from its snapshot, so later library edits never change what I sent. Editing it asks me to duplicate it first.

**One-page check.** The preview measures rendered height. When content spills past page 1, the page counter turns amber and shows how many lines over. Each bullet that wraps onto a new line by only one to three words gets a small marker in the editor, since tightening those is the cheapest way to save a line.

**Job-posting keyword match (no AI).** On the Job posting tab, I paste the posting. The app pulls candidate keywords: words and two-word phrases that are not stop words, ranked by frequency, plus any word that matches an existing tag. Show them as chips in two groups: *covered* (appears in the selected bullets or skills) and *missing*. Clicking a missing keyword filters the left panel to variants that contain it or carry it as a tag, so I can swap one in. I can delete a keyword chip or add my own. Save the posting text and chips with the version.

**Tag filter and search.** Filtering by tags or text in the Edit tab highlights matching variants inside each point's dropdown and dims points with no match. It never changes selections by itself.

**Autosave and undo.** Save to disk about 500 ms after the last change. Keep an in-memory undo/redo stack (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z) for the session.

**Application log.** A simple list view of all versions with company, role, status, submitted date, and a link to open each one. Sort by date, filter by status.

## Tech stack and storage

Use a local web app: a React front end plus a very small Node server that reads and writes JSON files. It runs with one command and keeps all data in a folder I can put under git.

| Layer | Choice | Why |
| --- | --- | --- |
| Front end | React + TypeScript + Vite | Fast reloads, well known to Claude Code |
| Styling (app UI) | Tailwind CSS | Quick to build the editor panels |
| State | Zustand | Simple global store with easy undo/redo |
| Drag and drop | dnd-kit | Sortable lists for sections, entries, points |
| Validation | zod | Catches broken JSON on load with a clear message |
| Server | Node + Express (or Vite middleware), 4–5 routes | Reads and writes `data/` on disk |
| Storage | `data/library.json`, `data/versions/*.json` | Human-readable, diffable, easy to back up |
| PDF export | Browser print with print CSS (Phase 2); optional Playwright route later | Preview and PDF use the same HTML |
| Tests | Vitest for `resolve()` and keyword logic | The core logic is pure functions |

**API routes:** `GET /api/library`, `PUT /api/library`, `GET /api/versions`, `GET/PUT/DELETE /api/versions/:id`. Writes go to a temp file and are then renamed, so a crash cannot corrupt data. Keep the last 20 copies of each file in `data/.backups/` with a timestamp.

**Folder layout (suggested):**

```
resume-tailor/
  SPEC.md  CLAUDE.md  package.json
  server/index.ts
  src/
    types.ts            // the data model above
    lib/resolve.ts      // library + version -> ResolvedResume
    lib/keywords.ts     // job-posting keyword extraction
    store/              // Zustand store, undo/redo
    components/editor/  // left panel
    components/preview/ // right panel + resume template
  data/
    library.json
    versions/
```

Run with `npm run dev`, which starts both the server and Vite, and open `http://localhost:5173`.

## Rendering and export

The preview and the PDF must come from the same HTML and CSS, so what I see is exactly what I send. The resume template is one React component, `ResumeTemplate`, that takes a `ResolvedResume` and `StyleSettings` and returns plain HTML.

**Template (match my current resume closely):**

- Name centred at the top, contact line below it, separated by vertical bars, with links clickable in the PDF.
- Section headings in small caps or bold caps with a thin rule underneath.
- Entry line 1: organization (bold) on the left, location on the right. Line 2: title (italic) on the left, dates on the right, formatted like "Dec 2025 – Present".
- Bullets with a small hanging indent. Only `**bold**` is supported in bullet text.
- Skills as label: comma-separated items, one group per line.
- Default style: a serif or clean sans font that is installed or self-hosted (no web-font request at print time), body 10.5 pt, margins 0.5–0.7 in, US Letter.

**Page measurement.** Render the page at real size (8.5 × 11 in at 96 px per inch). Measure the content height after fonts load, and draw a dashed line at each page boundary. The page counter uses the same number.

**Export.**

1. PDF: the export button opens the browser print dialog with print CSS that hides the editor and prints only the page, with margins set by the template. The default file name is `First_Last_Resume_<Company>.pdf`.
2. Plain text: copy to clipboard, for job portals that ask you to paste your resume.
3. Optional later: a server route using Playwright to save the PDF directly into `exports/`, and a .docx export for portals that require Word.

Rendered text must be real, selectable text (not an image), so applicant tracking systems can read it.

## Build phases and acceptance criteria

Build in four phases. Each one ends with something I can use, and Claude Code should stop after each phase for me to test.

**Phase 1: Data and preview.** Types, zod schemas, the file server, `resolve()`, and the resume template. Seed `library.json` from my current resume, giving each existing bullet one variant and one starter version.

- [ ] `npm run dev` starts the app with no errors
- [ ] The preview shows my current resume, and it looks like my existing PDF
- [ ] Changing `library.json` by hand and reloading updates the preview
- [ ] Vitest tests for `resolve()` pass

**Phase 2: The editor.** Left panel Edit tab, version picker, New and Duplicate, inline editing, variant switcher, include toggles, drag-to-reorder, autosave, undo/redo, page counter, and PDF export through print.

- [ ] I can make a new version by duplicating one, swap three bullets, and export a PDF in under 2 minutes
- [ ] Edits survive a browser refresh and a server restart
- [ ] Editing a shared variant asks "Update everywhere" or "Save as new variant"
- [ ] The page counter turns amber when content passes one page, and the PDF matches the preview line for line

**Phase 3: Library and tags.** Library tab (add, archive, merge points; manage variants), tags on variants, tag filter and search, keyboard shortcuts, click-preview-to-jump.

- [ ] I can find every variant tagged `risk` across all entries in one step
- [ ] Archived points disappear from the Edit tab but stay in old versions

**Phase 4: Job posting and tracking.** Job posting tab with keyword chips, submitted-version snapshots, the application log, plain-text export, and short-wrap markers.

- [ ] Pasting a posting shows covered and missing keywords, and clicking a missing one filters to matching variants
- [ ] After I mark a version submitted, editing the library does not change its preview
- [ ] The application log lists every version with status and date

## Out of scope and open questions

**Out of scope for v1** (design so these can be added later without changing the data model):

- AI features, such as suggesting which variant fits a posting or drafting a new variant. A later version could call the Claude API from the server, with the API key kept in a local `.env` file.
- Cover letters. These could reuse the same library-plus-version idea.
- Multiple resume templates. Keep `ResumeTemplate` separate so a second one can be added.
- Cloud sync, logins, mobile layout.

**Open questions to settle with Claude Code before Phase 1**

- [ ] Font and exact layout: match my current resume file, or start from a clean default?
- [ ] Page size: US Letter (default for US and Canadian applications) or A4 as well?
- [ ] Should Education entries also have selectable points (e.g. relevant courses for each role), or stay fixed?
- [ ] Should the summary or objective line, if I use one, be a section with variants like the others?
