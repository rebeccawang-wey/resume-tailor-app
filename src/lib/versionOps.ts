// Pure operations on versions and the library. Each mutates the object it is given, so call
// them inside an immer `produce` (the store does), which turns them into immutable updates.
import { current, isDraft } from "immer";
import { nanoid } from "nanoid";
import type { Library, Point, ResolvedResume, Section, Version } from "../types";

/** Where a list of selected points lives in a version: under an entry, or a paragraph section. */
export type PointCtx = { kind: "entry"; entryId: string } | { kind: "paragraph"; sectionId: string };
export type SelectedPoint = { pointId: string; variantId: string; order: number };

export const newId = () => nanoid(10);

// ---------- reading ----------

export function getSelected(v: Version, ctx: PointCtx): SelectedPoint[] {
  const list =
    ctx.kind === "entry"
      ? v.entries.find((e) => e.entryId === ctx.entryId)?.points
      : v.paragraphs.find((p) => p.sectionId === ctx.sectionId)?.points;
  return [...(list ?? [])].sort((a, b) => a.order - b.order);
}

/** True when the version shows this variant anywhere. */
export function versionUsesVariant(v: Version, variantId: string): boolean {
  return (
    v.entries.some((e) => e.included && e.points.some((p) => p.variantId === variantId)) ||
    v.paragraphs.some((p) => p.points.some((x) => x.variantId === variantId))
  );
}

/** Other draft versions that would change if this variant's text changed. Submitted versions
 *  render from their snapshot, so they are never affected and not counted. */
export function otherVersionsUsing(versions: Version[], variantId: string, excludeId: string): Version[] {
  return versions.filter((v) => v.id !== excludeId && v.status !== "submitted" && versionUsesVariant(v, variantId));
}

export type PointLocation = { point: Point; section: Section; entryId?: string };

export function findPoint(lib: Library, pointId: string): PointLocation | undefined {
  for (const section of lib.sections) {
    const p = section.points.find((x) => x.id === pointId);
    if (p) return { point: p, section };
    for (const e of section.entries) {
      const q = e.points.find((x) => x.id === pointId);
      if (q) return { point: q, section, entryId: e.id };
    }
  }
  return undefined;
}

export function findVariant(lib: Library, variantId: string) {
  for (const section of lib.sections) {
    for (const p of [...section.points, ...section.entries.flatMap((e) => e.points)]) {
      const variant = p.variants.find((x) => x.id === variantId);
      if (variant) return { point: p, variant };
    }
  }
  return undefined;
}

// ---------- version edits ----------

function selectedList(v: Version, ctx: PointCtx): SelectedPoint[] {
  if (ctx.kind === "entry") {
    let rec = v.entries.find((e) => e.entryId === ctx.entryId);
    if (!rec) {
      rec = { entryId: ctx.entryId, included: true, order: nextEntryOrder(v), points: [] };
      v.entries.push(rec);
    }
    return rec.points;
  }
  let rec = v.paragraphs.find((p) => p.sectionId === ctx.sectionId);
  if (!rec) {
    rec = { sectionId: ctx.sectionId, points: [] };
    v.paragraphs.push(rec);
  }
  return rec.points;
}

const nextEntryOrder = (v: Version) => Math.max(-1, ...v.entries.map((e) => e.order)) + 1;

/** Include or exclude a point. Including appends it at the end with the given variant. */
export function setPointIncluded(v: Version, ctx: PointCtx, pointId: string, variantId: string, on: boolean) {
  const list = selectedList(v, ctx);
  const i = list.findIndex((p) => p.pointId === pointId);
  if (on && i < 0) list.push({ pointId, variantId, order: Math.max(-1, ...list.map((p) => p.order)) + 1 });
  if (!on && i >= 0) list.splice(i, 1);
}

export function selectVariant(v: Version, ctx: PointCtx, pointId: string, variantId: string) {
  const sel = selectedList(v, ctx).find((p) => p.pointId === pointId);
  if (sel) sel.variantId = variantId;
  else setPointIncluded(v, ctx, pointId, variantId, true);
}

/** Replace a variant id everywhere in one version (used by "Save as new variant"). */
export function swapVariant(v: Version, fromId: string, toId: string) {
  for (const list of [...v.entries.map((e) => e.points), ...v.paragraphs.map((p) => p.points)])
    for (const p of list) if (p.variantId === fromId) p.variantId = toId;
}

export function reorderPoints(v: Version, ctx: PointCtx, orderedPointIds: string[]) {
  const list = selectedList(v, ctx);
  orderedPointIds.forEach((id, i) => {
    const p = list.find((x) => x.pointId === id);
    if (p) p.order = i;
  });
  list.sort((a, b) => a.order - b.order);
}

/** Include/exclude an entry. A newly included entry with no record gets each point's first variant. */
export function setEntryIncluded(v: Version, entryId: string, on: boolean, libPoints: Point[] = []) {
  const rec = v.entries.find((e) => e.entryId === entryId);
  if (rec) {
    rec.included = on;
    return;
  }
  if (!on) return;
  v.entries.push({
    entryId,
    included: true,
    order: nextEntryOrder(v),
    points: libPoints.filter((p) => !p.archived).map((p, i) => ({ pointId: p.id, variantId: p.variants[0].id, order: i })),
  });
}

/** Reorder the given entries (one section's) among the order slots they already occupy. */
export function reorderEntries(v: Version, orderedEntryIds: string[]) {
  const recs = orderedEntryIds.map((id) => {
    let rec = v.entries.find((e) => e.entryId === id);
    if (!rec) {
      rec = { entryId: id, included: false, order: nextEntryOrder(v), points: [] };
      v.entries.push(rec);
    }
    return rec;
  });
  const slots = recs.map((r) => r.order).sort((a, b) => a - b);
  recs.forEach((r, i) => (r.order = slots[i]));
}

export function setSectionIncluded(v: Version, sectionId: string, on: boolean) {
  const order = v.layout.sectionOrder;
  const i = order.indexOf(sectionId);
  if (on && i < 0) order.push(sectionId);
  if (!on && i >= 0) order.splice(i, 1);
}

export function reorderSections(v: Version, orderedIds: string[]) {
  v.layout.sectionOrder = orderedIds;
}

/** Toggle one skill item, keeping items in library order. */
export function setSkillItem(v: Version, lib: Library, groupId: string, itemId: string, on: boolean) {
  const group = lib.skills.find((g) => g.id === groupId);
  if (!group) return;
  let rec = v.skills.find((s) => s.groupId === groupId);
  if (!rec) {
    rec = { groupId, itemIds: [] };
    v.skills.push(rec);
  }
  const set = new Set(rec.itemIds);
  if (on) set.add(itemId);
  else set.delete(itemId);
  rec.itemIds = group.items.map((i) => i.id).filter((id) => set.has(id));
}

export function setSkillGroup(v: Version, lib: Library, groupId: string, on: boolean) {
  const group = lib.skills.find((g) => g.id === groupId);
  if (!group) return;
  const rec = v.skills.find((s) => s.groupId === groupId);
  const itemIds = on ? group.items.map((i) => i.id) : [];
  if (rec) rec.itemIds = itemIds;
  else v.skills.push({ groupId, itemIds });
}

// ---------- library edits ----------

export function setVariantText(lib: Library, variantId: string, text: string, now: string) {
  const found = findVariant(lib, variantId);
  if (!found) return;
  found.variant.text = text;
  found.variant.updatedAt = now;
}

/** Add a variant to a point (after the given variant, or at the end). Returns its id. */
export function addVariant(lib: Library, pointId: string, text: string, now: string, opts: { tags?: string[]; after?: string } = {}) {
  const loc = findPoint(lib, pointId);
  if (!loc) throw new Error(`Point ${pointId} not found`);
  const id = newId();
  const variant = { id, text, tags: opts.tags ?? [], createdAt: now, updatedAt: now };
  const at = opts.after ? loc.point.variants.findIndex((x) => x.id === opts.after) : -1;
  if (at >= 0) loc.point.variants.splice(at + 1, 0, variant);
  else loc.point.variants.push(variant);
  return id;
}

/** Add a point with one (blank) variant under an entry or a paragraph section. */
export function addPoint(lib: Library, ctx: PointCtx, label: string, now: string) {
  const point: Point = { id: newId(), label, variants: [{ id: newId(), text: "", tags: [], createdAt: now, updatedAt: now }] };
  if (ctx.kind === "paragraph") {
    const s = lib.sections.find((x) => x.id === ctx.sectionId);
    if (!s) throw new Error(`Section ${ctx.sectionId} not found`);
    s.points.push(point);
  } else {
    const e = lib.sections.flatMap((s) => s.entries).find((x) => x.id === ctx.entryId);
    if (!e) throw new Error(`Entry ${ctx.entryId} not found`);
    e.points.push(point);
  }
  return { pointId: point.id, variantId: point.variants[0].id };
}

export function setPointLabel(lib: Library, pointId: string, label: string) {
  const loc = findPoint(lib, pointId);
  if (loc) loc.point.label = label;
}

// ---------- new versions ----------

export function slugId(name: string) {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug || "version"}-${nanoid(5).replace(/[^A-Za-z0-9]/g, "x").toLowerCase()}`;
}

/** Copy a version's selections under a new identity, as a fresh draft. */
export function duplicateVersion(src: Version, init: { id: string; name: string; company?: string; role?: string; now: string }): Version {
  // structuredClone can't copy an immer draft (a Proxy), so unwrap it first.
  const copy: Version = structuredClone(isDraft(src) ? current(src) : src);
  copy.id = init.id;
  copy.name = init.name;
  copy.company = init.company;
  copy.role = init.role;
  copy.status = "draft";
  copy.createdAt = init.now;
  copy.updatedAt = init.now;
  delete copy.submittedAt;
  delete copy.snapshot;
  // A copy is for a different job: start with an empty posting.
  delete copy.jobDescription;
  delete copy.keywords;
  return copy;
}

// ---------- submitting ----------

/** Freeze a version: record when it was sent and store exactly what it rendered. */
export function markSubmitted(v: Version, snapshot: ResolvedResume, now: string) {
  v.status = "submitted";
  v.submittedAt = now;
  v.snapshot = snapshot;
  v.updatedAt = now;
}
