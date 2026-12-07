import { readFileSync } from "node:fs";
import { produce } from "immer";
import { describe, expect, it } from "vitest";
import { LibrarySchema, VersionSchema, type Library, type Version } from "../types";
import { buildDefaultVersion } from "./defaultVersion";
import {
  addEntry,
  allTags,
  deleteVariant,
  mergePoints,
  mergeTargets,
  pointMatches,
  setPointArchived,
  setVariantTags,
  updateEntry,
  variantMatches,
  versionsUsingVariant,
} from "./libraryOps";
import { resolve } from "./resolve";
import { addVariant, duplicateVersion, getSelected, setPointIncluded } from "./versionOps";

const T = "2026-01-01T00:00:00.000Z";
const lib: Library = LibrarySchema.parse(JSON.parse(readFileSync("src/lib/__fixtures__/library.json", "utf8")));
const base: Version = buildDefaultVersion(lib, { id: "base", name: "Base", now: T });
const projects = lib.sections.find((s) => s.title.startsWith("Research"))!;
const varLab = projects.entries[0]; // points: DuckDB database, VaR / ES estimators, Stress-period analysis
const ctx = { kind: "entry" as const, entryId: varLab.id };
const [pDuck, pVar, pCalm] = varLab.points;
const bullets = (l: Library, v: Version) => JSON.stringify(resolve(l, v));

describe("filtering", () => {
  it("finds every variant tagged risk across all entries", () => {
    const hits = lib.sections
      .flatMap((s) => [...s.points, ...s.entries.flatMap((e) => e.points)])
      .flatMap((p) => p.variants.filter((v) => variantMatches(v, { tags: ["risk"], text: "" }, p.label)));
    expect(hits.length).toBe(2);
    expect(hits.every((v) => v.tags.includes("risk"))).toBe(true);
  });

  it("requires all tags, is case-insensitive, and searches text, tags and label", () => {
    const v = pVar.variants[0]; // tags: risk, python, sql, quant
    expect(variantMatches(v, { tags: ["RISK", "python"], text: "" })).toBe(true);
    expect(variantMatches(v, { tags: ["risk", "leadership"], text: "" })).toBe(false);
    expect(variantMatches(v, { tags: [], text: "garch" })).toBe(true);
    expect(variantMatches(v, { tags: [], text: "quant" })).toBe(true);
    expect(variantMatches(v, { tags: [], text: "estimators" }, "VaR / ES estimators")).toBe(true);
    expect(variantMatches(v, { tags: [], text: "pension" })).toBe(false);
    expect(pointMatches(pDuck, { tags: ["risk"], text: "" })).toBe(false);
  });

  it("lists tags with counts, most used first", () => {
    const tags = allTags(lib);
    expect(tags[0].count).toBeGreaterThanOrEqual(tags[1].count);
    expect(tags.find((t) => t.tag === "risk")?.count).toBe(2);
  });
});

describe("variants", () => {
  it("normalizes and de-duplicates tags", () => {
    const l = produce(lib, (d) => setVariantTags(d, pDuck.variants[0].id, ["Client Facing", "sql", "SQL", " "], T));
    expect(l.sections.find((s) => s.id === projects.id)!.entries[0].points[0].variants[0].tags).toEqual(["client-facing", "sql"]);
  });

  it("deleting a variant moves versions to the first remaining one", () => {
    let alt = "";
    const l1 = produce(lib, (d) => {
      alt = addVariant(d, pDuck.id, "Alt wording", T);
    });
    const v1 = produce(base, (d) => {
      getSelected(d, ctx);
      d.entries.find((e) => e.entryId === varLab.id)!.points.find((p) => p.pointId === pDuck.id)!.variantId = alt;
    });
    const [l2, [v2]] = produce([l1, [v1]] as [Library, Version[]], ([dl, dv]) => {
      expect(deleteVariant(dl, dv, alt)).toBe(true);
    });
    expect(getSelected(v2, ctx).find((p) => p.pointId === pDuck.id)!.variantId).toBe(pDuck.variants[0].id);
    expect(bullets(l2, v2)).toContain("Built a DuckDB database");
  });

  it("refuses to delete a point's last variant", () => {
    produce(lib, (d) => {
      expect(deleteVariant(d, [], pDuck.variants[0].id)).toBe(false);
    });
  });

  it("counts every version using a variant, submitted included", () => {
    const sent: Version = { ...duplicateVersion(base, { id: "s", name: "S", now: T }), status: "submitted" };
    expect(versionsUsingVariant([base, sent], pVar.variants[0].id)).toHaveLength(2);
  });
});

describe("points", () => {
  it("archiving keeps the point in versions that use it", () => {
    const l = produce(lib, (d) => setPointArchived(d, pCalm.id, true));
    expect(l.sections.find((s) => s.id === projects.id)!.entries[0].points[2].archived).toBe(true);
    expect(bullets(l, base)).toContain("Comparing model accuracy");
    const back = produce(l, (d) => setPointArchived(d, pCalm.id, false));
    expect(back.sections.find((s) => s.id === projects.id)!.entries[0].points[2].archived).toBeUndefined();
  });

  it("only offers merge targets in the same entry", () => {
    expect(mergeTargets(lib, pDuck.id).map((p) => p.id)).toEqual([pVar.id, pCalm.id]);
  });

  it("merges variants and repoints versions", () => {
    const onlyCalm = produce(base, (d) => setPointIncluded(d, ctx, pVar.id, pVar.variants[0].id, false));
    const [l, [vBoth, vCalm]] = produce([lib, [base, onlyCalm]] as [Library, Version[]], ([dl, dv]) => {
      expect(mergePoints(dl, dv, pCalm.id, pVar.id)).toBe(true);
    });
    const e = l.sections.find((s) => s.id === projects.id)!.entries[0];
    expect(e.points.map((p) => p.id)).toEqual([pDuck.id, pVar.id]);
    expect(e.points[1].variants.map((v) => v.id)).toEqual([pVar.variants[0].id, pCalm.variants[0].id]);
    // Version that had both keeps the target's wording and drops the source.
    expect(getSelected(vBoth, ctx).map((p) => p.pointId)).toEqual([pDuck.id, pVar.id]);
    expect(bullets(l, vBoth)).not.toContain("Comparing model accuracy");
    // Version that had only the source now shows the same wording under the target.
    expect(getSelected(vCalm, ctx).find((p) => p.pointId === pVar.id)!.variantId).toBe(pCalm.variants[0].id);
    expect(bullets(l, vCalm)).toContain("Comparing model accuracy");
    expect(LibrarySchema.parse(l)).toBeTruthy();
    expect(VersionSchema.parse(vCalm)).toBeTruthy();
  });

  it("refuses to merge across entries", () => {
    const other = projects.entries[1].points[0];
    produce([lib, [base]] as [Library, Version[]], ([dl, dv]) => {
      expect(mergePoints(dl, dv, pDuck.id, other.id)).toBe(false);
    });
  });
});

describe("entries", () => {
  it("adds and edits an entry; blank optional fields are removed", () => {
    let id = "";
    const l = produce(lib, (d) => {
      id = addEntry(d, projects.id);
      updateEntry(d, id, { org: " Acme ", title: "Analyst", start: "2027-05", end: "present", location: "" });
    });
    const e = l.sections.find((s) => s.id === projects.id)!.entries.at(-1)!;
    expect(e).toEqual({ id, org: "Acme", title: "Analyst", start: "2027-05", end: "present", points: [] });
    expect(LibrarySchema.parse(l)).toBeTruthy();
    const l2 = produce(l, (d) => updateEntry(d, id, { end: "" }));
    expect(l2.sections.find((s) => s.id === projects.id)!.entries.at(-1)!.end).toBeUndefined();
  });
});
