import { readFileSync } from "node:fs";
import { produce } from "immer";
import { describe, expect, it } from "vitest";
import { LibrarySchema, VersionSchema, type Library, type Version } from "../types";
import { buildDefaultVersion } from "./defaultVersion";
import {
  addPoint,
  addVariant,
  duplicateVersion,
  getSelected,
  otherVersionsUsing,
  reorderEntries,
  reorderPoints,
  selectVariant,
  setEntryIncluded,
  setPointIncluded,
  setSectionIncluded,
  setSkillItem,
  setVariantText,
  slugId,
  swapVariant,
} from "./versionOps";
import { resolve } from "./resolve";

const T = "2026-01-01T00:00:00.000Z";
// A frozen copy of the seed library, so editing real data never breaks these tests.
const lib: Library = LibrarySchema.parse(JSON.parse(readFileSync("src/lib/__fixtures__/library.json", "utf8")));
const base: Version = buildDefaultVersion(lib, { id: "base", name: "Base", now: T });
const exp = lib.sections.find((s) => s.title.startsWith("Research"))!;
const entry = exp.entries[0]; // VaR lab, 3 points
const ctx = { kind: "entry" as const, entryId: entry.id };
const prof = lib.sections.find((s) => s.kind === "paragraph")!;

describe("version ops", () => {
  it("excludes and re-includes a point at the end", () => {
    const p0 = entry.points[0];
    const v1 = produce(base, (d) => setPointIncluded(d, ctx, p0.id, p0.variants[0].id, false));
    expect(getSelected(v1, ctx).map((p) => p.pointId)).toEqual([entry.points[1].id, entry.points[2].id]);
    const v2 = produce(v1, (d) => setPointIncluded(d, ctx, p0.id, p0.variants[0].id, true));
    expect(getSelected(v2, ctx).map((p) => p.pointId)).toEqual([entry.points[1].id, entry.points[2].id, p0.id]);
    expect(base.entries.find((e) => e.entryId === entry.id)!.points).toHaveLength(3); // original untouched
  });

  it("reorders points", () => {
    const ids = entry.points.map((p) => p.id).reverse();
    const v = produce(base, (d) => reorderPoints(d, ctx, ids));
    expect(getSelected(v, ctx).map((p) => p.pointId)).toEqual(ids);
  });

  it("reorders entries within their existing order slots", () => {
    const ids = exp.entries.map((e) => e.id);
    const before = ids.map((id) => base.entries.find((e) => e.entryId === id)!.order);
    const v = produce(base, (d) => reorderEntries(d, [...ids].reverse()));
    const r = resolve(lib, v).sections.find((s) => s.title === exp.title)!;
    if (r.kind !== "entries") throw new Error();
    expect(r.entries.map((e) => e.org)).toEqual([...exp.entries].reverse().map((e) => e.org));
    expect(ids.map((id) => v.entries.find((e) => e.entryId === id)!.order).sort()).toEqual(before.sort());
  });

  it("toggles entries and sections", () => {
    let v = produce(base, (d) => setEntryIncluded(d, entry.id, false));
    expect(v.entries.find((e) => e.entryId === entry.id)!.included).toBe(false);
    v = produce(v, (d) => setSectionIncluded(d, prof.id, false));
    expect(resolve(lib, v).sections.map((s) => s.title)).not.toContain("Profile");
    v = produce(v, (d) => setSectionIncluded(d, prof.id, true));
    expect(v.layout.sectionOrder.at(-1)).toBe(prof.id);
  });

  it("includes a never-seen entry with each point's first variant", () => {
    const v = produce(base, (d) => {
      d.entries = d.entries.filter((e) => e.entryId !== entry.id);
      setEntryIncluded(d, entry.id, true, entry.points);
    });
    expect(getSelected(v, ctx)).toHaveLength(3);
  });

  it("keeps skill items in library order", () => {
    const g = lib.skills[1];
    let v = produce(base, (d) => setSkillItem(d, lib, g.id, g.items[0].id, false));
    v = produce(v, (d) => setSkillItem(d, lib, g.id, g.items[0].id, true));
    expect(v.skills.find((s) => s.groupId === g.id)!.itemIds).toEqual(g.items.map((i) => i.id));
  });
});

describe("variants shared across versions", () => {
  const p = entry.points[1];
  const vid = p.variants[0].id;
  const other = duplicateVersion(base, { id: "other", name: "Other", now: T });
  const submitted: Version = { ...duplicateVersion(base, { id: "sent", name: "Sent", now: T }), status: "submitted" };

  it("counts other draft versions only", () => {
    expect(otherVersionsUsing([base, other, submitted], vid, "base").map((v) => v.id)).toEqual(["other"]);
    const unselected = produce(other, (d) => setPointIncluded(d, ctx, p.id, vid, false));
    expect(otherVersionsUsing([base, unselected], vid, "base")).toHaveLength(0);
  });

  it("update everywhere: library edit shows in every version", () => {
    const lib2 = produce(lib, (d) => setVariantText(d, vid, "Edited text", T));
    for (const v of [base, other]) expect(JSON.stringify(resolve(lib2, v))).toContain("Edited text");
  });

  it("save as new variant: only this version switches", () => {
    let newVid = "";
    const lib2 = produce(lib, (d) => {
      newVid = addVariant(d, p.id, "New wording", T, { after: vid, tags: ["x"] });
    });
    const mine = produce(base, (d) => swapVariant(d, vid, newVid));
    expect(JSON.stringify(resolve(lib2, mine))).toContain("New wording");
    expect(JSON.stringify(resolve(lib2, other))).not.toContain("New wording");
    expect(lib2.sections.flatMap((s) => s.entries).find((e) => e.id === entry.id)!.points[1].variants.map((v) => v.text)).toEqual([
      p.variants[0].text,
      "New wording",
    ]);
  });

  it("selectVariant switches the chosen wording", () => {
    let newVid = "";
    const lib2 = produce(lib, (d) => {
      newVid = addVariant(d, p.id, "Alt", T);
    });
    const v = produce(base, (d) => selectVariant(d, ctx, p.id, newVid));
    expect(getSelected(v, ctx).find((x) => x.pointId === p.id)!.variantId).toBe(newVid);
    expect(JSON.stringify(resolve(lib2, v))).toContain('"Alt"');
  });
});

describe("adding content", () => {
  it("adds a point with one blank variant to an entry and a paragraph", () => {
    let ids = { pointId: "", variantId: "" };
    const lib2 = produce(lib, (d) => {
      ids = addPoint(d, ctx, "New", T);
      addPoint(d, { kind: "paragraph", sectionId: prof.id }, "Sentence", T);
    });
    const e = lib2.sections.flatMap((s) => s.entries).find((x) => x.id === entry.id)!;
    expect(e.points.at(-1)).toMatchObject({ id: ids.pointId, label: "New", variants: [{ id: ids.variantId, text: "" }] });
    expect(lib2.sections.find((s) => s.id === prof.id)!.points).toHaveLength(prof.points.length + 1);
    expect(LibrarySchema.parse(lib2)).toBeTruthy();
  });
});

describe("new versions", () => {
  it("duplicate is a fresh draft with the same selections", () => {
    const sent: Version = {
      ...base,
      status: "submitted",
      submittedAt: T,
      snapshot: resolve(lib, base),
      jobDescription: "Old posting",
      keywords: { added: ["x"], removed: [] },
    };
    const d = duplicateVersion(sent, { id: "d1", name: "Copy", company: "Example Corp", now: "2027-01-01T00:00:00Z" });
    expect(VersionSchema.parse(d)).toBeTruthy();
    expect(d).toMatchObject({ id: "d1", name: "Copy", company: "Example Corp", status: "draft" });
    expect(d.snapshot).toBeUndefined();
    expect(d.jobDescription).toBeUndefined();
    expect(d.keywords).toBeUndefined();
    expect(d.entries).toEqual(base.entries);
    d.entries[0].included = false;
    expect(base.entries[0].included).toBe(true); // deep copy
  });

  it("slugId makes safe, readable file ids", () => {
    expect(slugId("Example Corp – Data Analyst")).toMatch(/^example-corp-data-analyst-[a-z0-9x]{5}$/);
    expect(slugId("!!!")).toMatch(/^version-/);
  });
});

describe("duplicating inside a store change", () => {
  // Regression: "+ New" starting from an existing version copied an immer draft with
  // structuredClone, which throws on Proxies, so "Create" did nothing.
  it("works when the source is an immer draft", () => {
    const doc = { versions: { base } as Record<string, Version> };
    const next = produce(doc, (d) => {
      d.versions.copy = duplicateVersion(d.versions.base as Version, { id: "copy", name: "Copy", now: T });
    });
    expect(next.versions.copy).toMatchObject({ id: "copy", name: "Copy", status: "draft" });
    expect(next.versions.copy.entries).toEqual(base.entries);
    expect(VersionSchema.parse(next.versions.copy)).toBeTruthy();
  });
});
