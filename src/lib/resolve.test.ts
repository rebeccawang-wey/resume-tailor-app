import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LibrarySchema, VersionSchema, type Library, type Version } from "../types";
import { buildDefaultVersion } from "./defaultVersion";
import { formatDates, parseBold } from "./format";
import { resolve } from "./resolve";

const T = "2026-01-01T00:00:00.000Z";
const v = (id: string, text: string) => ({ id, text, tags: [], createdAt: T, updatedAt: T });

const library: Library = {
  header: { name: "Test Person", contacts: [{ label: "Email", value: "a@b.c", url: "mailto:a@b.c" }] },
  sections: [
    {
      id: "prof",
      title: "Profile",
      kind: "paragraph",
      entries: [],
      points: [
        { id: "s1", label: "intro", variants: [v("s1a", "First sentence."), v("s1b", "First, reworded.")] },
        { id: "s2", label: "more", variants: [v("s2a", "Second sentence.")] },
      ],
    },
    {
      id: "exp",
      title: "Experience",
      kind: "entries",
      entryLayout: "role",
      points: [],
      entries: [
        {
          id: "e1",
          org: "Org One",
          title: "Analyst",
          start: "2025-12",
          end: "present",
          points: [
            { id: "p1", label: "a", variants: [v("p1a", "A plain"), v("p1b", "A **bold**")] },
            { id: "p2", label: "b", variants: [v("p2a", "B")] },
            { id: "p3", label: "c", archived: true, variants: [v("p3a", "C archived")] },
          ],
        },
        { id: "e2", org: "Org Two", title: "Intern", dateLabel: "Summer 2024", points: [] },
      ],
    },
    { id: "sk", title: "Skills", kind: "skills", entries: [], points: [] },
  ],
  skills: [
    {
      id: "g1",
      label: "Tools",
      items: [
        { id: "i1", text: "Python", tags: [] },
        { id: "i2", text: "SQL", tags: [] },
        { id: "i3", text: "R", tags: [] },
      ],
    },
    { id: "g2", label: "Empty", items: [{ id: "i4", text: "Nope", tags: [] }] },
  ],
};

const base: Version = {
  id: "v1",
  name: "Test",
  status: "draft",
  createdAt: T,
  updatedAt: T,
  layout: { sectionOrder: ["prof", "exp", "sk"] },
  entries: [
    {
      entryId: "e1",
      included: true,
      order: 1,
      points: [
        { pointId: "p2", variantId: "p2a", order: 0 },
        { pointId: "p1", variantId: "p1b", order: 1 },
      ],
    },
    { entryId: "e2", included: true, order: 0, points: [] },
  ],
  paragraphs: [
    {
      sectionId: "prof",
      points: [
        { pointId: "s2", variantId: "s2a", order: 1 },
        { pointId: "s1", variantId: "s1b", order: 0 },
      ],
    },
  ],
  skills: [
    { groupId: "g1", itemIds: ["i3", "i1"] },
    { groupId: "g2", itemIds: [] },
  ],
  style: { fontFamily: "Carlito", fontSizePt: 10, marginIn: 0.6, lineHeight: 1.16, pageSize: "Letter" },
};

describe("resolve", () => {
  it("follows section order and the version's selections", () => {
    const r = resolve(library, base);
    expect(r.header.name).toBe("Test Person");
    expect(r.sections.map((s) => s.title)).toEqual(["Profile", "Experience", "Skills"]);
  });

  it("joins selected paragraph sentences in order using the chosen variant", () => {
    const prof = resolve(library, base).sections[0];
    expect(prof).toEqual({
      kind: "paragraph",
      title: "Profile",
      text: "First, reworded. Second sentence.",
      sentences: [
        { text: "First, reworded.", pointId: "s1" },
        { text: "Second sentence.", pointId: "s2" },
      ],
    });
  });

  it("orders entries and points by `order` and uses the selected variant text", () => {
    const exp = resolve(library, base).sections[1];
    if (exp.kind !== "entries") throw new Error("wrong kind");
    expect(exp.entries.map((e) => e.org)).toEqual(["Org Two", "Org One"]);
    expect(exp.entries[1].bullets.map((b) => b.text)).toEqual(["B", "A **bold**"]);
    expect(exp.entries[1].dates).toBe("Dec. 2025 - Present");
    expect(exp.entries[0].dates).toBe("Summer 2024");
    expect(exp.entries[1].layout).toBe("role");
  });

  it("leaves out excluded entries and unselected points", () => {
    const ver: Version = { ...base, entries: base.entries.map((e) => (e.entryId === "e2" ? { ...e, included: false } : e)) };
    const exp = resolve(library, ver).sections[1];
    if (exp.kind !== "entries") throw new Error("wrong kind");
    expect(exp.entries.map((e) => e.org)).toEqual(["Org One"]);
    expect(exp.entries[0].bullets).toHaveLength(2);
  });

  it("renders skills in the version's item order and drops empty groups", () => {
    const sk = resolve(library, base).sections[2];
    expect(sk).toEqual({ kind: "skills", title: "Skills", groups: [{ label: "Tools", items: ["R", "Python"] }] });
  });

  it("omits sections not in sectionOrder and sections with nothing to show", () => {
    const ver: Version = { ...base, layout: { sectionOrder: ["sk", "exp"] }, entries: [] };
    expect(resolve(library, ver).sections.map((s) => s.title)).toEqual(["Skills"]);
  });

  it("skips missing ids and falls back to the first variant when a variant is gone", () => {
    const ver: Version = {
      ...base,
      entries: [
        {
          entryId: "e1",
          included: true,
          order: 0,
          points: [
            { pointId: "ghost", variantId: "x", order: 0 },
            { pointId: "p1", variantId: "deleted", order: 1 },
          ],
        },
        { entryId: "ghost-entry", included: true, order: 1, points: [] },
      ],
    };
    const exp = resolve(library, ver).sections[1];
    if (exp.kind !== "entries") throw new Error("wrong kind");
    expect(exp.entries).toHaveLength(1);
    expect(exp.entries[0].bullets.map((b) => b.text)).toEqual(["A plain"]);
  });

  it("skips blank variants", () => {
    const edited = structuredClone(library);
    edited.sections[1].entries[0].points[1].variants[0].text = "   ";
    const exp = resolve(edited, base).sections[1];
    if (exp.kind !== "entries") throw new Error("wrong kind");
    expect(exp.entries[1].bullets.map((b) => b.text)).toEqual(["A **bold**"]);
  });

  it("still resolves archived points that a version uses", () => {
    const ver: Version = {
      ...base,
      entries: [{ entryId: "e1", included: true, order: 0, points: [{ pointId: "p3", variantId: "p3a", order: 0 }] }],
    };
    const exp = resolve(library, ver).sections[1];
    if (exp.kind !== "entries") throw new Error("wrong kind");
    expect(exp.entries[0].bullets[0].text).toBe("C archived");
  });

  it("reflects library edits (versions reference, not copy)", () => {
    const edited = structuredClone(library);
    edited.sections[1].entries[0].points[1].variants[0].text = "B fixed typo";
    const exp = resolve(edited, base).sections[1];
    if (exp.kind !== "entries") throw new Error("wrong kind");
    expect(exp.entries[1].bullets[0].text).toBe("B fixed typo");
  });

  it("renders a submitted version from its snapshot, ignoring the library", () => {
    const snapshot = resolve(library, base);
    const submitted: Version = { ...base, status: "submitted", submittedAt: T, snapshot };
    const edited = structuredClone(library);
    edited.header.name = "Changed";
    expect(resolve(edited, submitted)).toEqual(snapshot);
  });

  it("is pure: does not mutate its inputs", () => {
    const lib = structuredClone(library);
    const ver = structuredClone(base);
    resolve(lib, ver);
    expect(lib).toEqual(library);
    expect(ver).toEqual(base);
  });
});

describe("buildDefaultVersion", () => {
  it("includes every entry with each non-archived point's first variant", () => {
    const ver = buildDefaultVersion(library, { id: "d", name: "Default", now: T });
    expect(VersionSchema.parse(ver)).toBeTruthy();
    expect(ver.entries.find((e) => e.entryId === "e1")!.points.map((p) => p.variantId)).toEqual(["p1a", "p2a"]);
    expect(ver.paragraphs[0].points.map((p) => p.variantId)).toEqual(["s1a", "s2a"]);
  });
});

describe("format helpers", () => {
  it("formats dates like the resume", () => {
    expect(formatDates({ start: "2026-05" })).toBe("May 2026");
    expect(formatDates({ start: "2026-08", end: "present" })).toBe("Aug. 2026 - Present");
    expect(formatDates({ start: "2026-08", dateLabel: "Ongoing" })).toBe("Ongoing");
    expect(formatDates({})).toBeUndefined();
  });

  it("parses **bold** and leaves stray markers alone", () => {
    expect(parseBold("**GPA:** 3.8")).toEqual([
      { text: "GPA:", bold: true },
      { text: " 3.8", bold: false },
    ]);
    expect(parseBold("a ** b")).toEqual([{ text: "a ** b", bold: false }]);
  });
});

describe("data files on disk", () => {
  it("library.json and every version file pass validation and resolve", () => {
    const lib = LibrarySchema.parse(JSON.parse(readFileSync("data/library.json", "utf8")));
    const files = readdirSync("data/versions").filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const ver = VersionSchema.parse(JSON.parse(readFileSync(`data/versions/${f}`, "utf8")));
      expect(resolve(lib, ver).sections.length).toBeGreaterThan(0);
    }
  });
});
