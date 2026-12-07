// Library-level edits (Phase 3) and tag/text filtering. Like versionOps, these mutate their
// arguments and are meant to run inside immer `produce` via the store.
import type { Entry, Library, Point, Variant, Version } from "../types";
import { stripMarkup } from "./format";
import { findPoint, findVariant, newId } from "./versionOps";

// ---------- filtering ----------

export type Filter = { tags: string[]; text: string };
export const EMPTY_FILTER: Filter = { tags: [], text: "" };
export const isFilterActive = (f: Filter) => f.tags.length > 0 || f.text.trim() !== "";

export const normTag = (t: string) => t.trim().toLowerCase().replace(/\s+/g, "-");

/** A variant matches when it carries every filter tag, and the search text (if any) appears in
 *  its text, its tags or the point's label. Case-insensitive. */
export function variantMatches(v: Variant, f: Filter, pointLabel = ""): boolean {
  const tags = v.tags.map(normTag);
  if (!f.tags.every((t) => tags.includes(normTag(t)))) return false;
  const q = f.text.trim().toLowerCase();
  if (!q) return true;
  return (
    stripMarkup(v.text).toLowerCase().includes(q) ||
    tags.some((t) => t.includes(normTag(q))) ||
    pointLabel.toLowerCase().includes(q)
  );
}

export const pointMatches = (p: Point, f: Filter) => p.variants.some((v) => variantMatches(v, f, p.label));

/** Every tag in the library with how many variants carry it, most used first. */
export function allTags(lib: Library): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of lib.sections)
    for (const p of [...s.points, ...s.entries.flatMap((e) => e.points)])
      for (const v of p.variants) for (const t of v.tags) counts.set(normTag(t), (counts.get(normTag(t)) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

// ---------- usage ----------

const selections = (v: Version) => [...v.entries.flatMap((e) => e.points), ...v.paragraphs.flatMap((p) => p.points)];

/** Versions (draft or submitted) that reference this variant. */
export const versionsUsingVariant = (versions: Version[], variantId: string) =>
  versions.filter((v) => selections(v).some((s) => s.variantId === variantId));

export const versionsUsingPoint = (versions: Version[], pointId: string) =>
  versions.filter((v) => selections(v).some((s) => s.pointId === pointId));

// ---------- variants ----------

export function setVariantTags(lib: Library, variantId: string, tags: string[], now: string) {
  const found = findVariant(lib, variantId);
  if (!found) return;
  found.variant.tags = [...new Set(tags.map(normTag).filter(Boolean))];
  found.variant.updatedAt = now;
}

export function setVariantNote(lib: Library, variantId: string, note: string, now: string) {
  const found = findVariant(lib, variantId);
  if (!found) return;
  if (note.trim()) found.variant.note = note.trim();
  else delete found.variant.note;
  found.variant.updatedAt = now;
}

/** Delete a variant. Versions that used it switch to the point's first remaining variant.
 *  The last variant of a point can't be deleted (archive the point instead). */
export function deleteVariant(lib: Library, versions: Version[], variantId: string) {
  const found = findVariant(lib, variantId);
  if (!found || found.point.variants.length <= 1) return false;
  const point = found.point;
  point.variants = point.variants.filter((v) => v.id !== variantId);
  const fallback = point.variants[0].id;
  for (const v of versions) for (const s of selections(v)) if (s.variantId === variantId) s.variantId = fallback;
  return true;
}

// ---------- points ----------

/** Archived points vanish from the Edit tab but keep rendering in versions that use them. */
export function setPointArchived(lib: Library, pointId: string, archived: boolean) {
  const loc = findPoint(lib, pointId);
  if (!loc) return;
  if (archived) loc.point.archived = true;
  else delete loc.point.archived;
}

/** Points that `pointId` may be merged into: the others in the same entry or paragraph section. */
export function mergeTargets(lib: Library, pointId: string): Point[] {
  const loc = findPoint(lib, pointId);
  if (!loc) return [];
  const siblings = loc.entryId ? loc.section.entries.find((e) => e.id === loc.entryId)!.points : loc.section.points;
  return siblings.filter((p) => p.id !== pointId);
}

/**
 * Merge point `fromId` into `intoId` (same entry or paragraph section): its variants move to the
 * end of the target, the source point is removed, and every version that selected the source
 * now selects the target with the same wording. If a version selected both, it keeps the
 * target's selection and drops the source.
 */
export function mergePoints(lib: Library, versions: Version[], fromId: string, intoId: string) {
  if (fromId === intoId || !mergeTargets(lib, fromId).some((p) => p.id === intoId)) return false;
  const from = findPoint(lib, fromId)!;
  const into = findPoint(lib, intoId)!;
  into.point.variants.push(...from.point.variants);
  if (from.entryId) {
    const e = from.section.entries.find((x) => x.id === from.entryId)!;
    e.points = e.points.filter((p) => p.id !== fromId);
  } else {
    from.section.points = from.section.points.filter((p) => p.id !== fromId);
  }
  for (const v of versions) {
    for (const list of [...v.entries.map((e) => e.points), ...v.paragraphs.map((p) => p.points)]) {
      const i = list.findIndex((s) => s.pointId === fromId);
      if (i < 0) continue;
      if (list.some((s) => s.pointId === intoId)) list.splice(i, 1);
      else list[i].pointId = intoId;
    }
  }
  return true;
}

// ---------- entries ----------

export function addEntry(lib: Library, sectionId: string): string {
  const s = lib.sections.find((x) => x.id === sectionId);
  if (!s) throw new Error(`Section ${sectionId} not found`);
  const id = newId();
  s.entries.push({ id, org: "New entry", title: "", points: [] });
  return id;
}

export type EntryPatch = Partial<Pick<Entry, "org" | "title" | "location" | "start" | "end" | "dateLabel" | "subtitle">>;

/** Update entry fields. Empty strings clear optional fields. */
export function updateEntry(lib: Library, entryId: string, patch: EntryPatch) {
  const e = lib.sections.flatMap((s) => s.entries).find((x) => x.id === entryId);
  if (!e) return;
  for (const [k, raw] of Object.entries(patch) as [keyof EntryPatch, string | undefined][]) {
    const val = raw?.trim();
    if (k === "org" || k === "title") e[k] = val ?? "";
    else if (val) (e as Record<string, unknown>)[k] = val;
    else delete e[k];
  }
}
