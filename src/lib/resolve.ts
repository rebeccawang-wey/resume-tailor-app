import type { Library, Point, ResolvedResume, ResolvedSection, Version } from "../types";
import { formatDates } from "./format";

type Selected = { pointId: string; variantId: string; order: number };

/** Pick the chosen variant of each selected point, in order. Missing points are skipped;
 *  a missing variant falls back to the point's first variant so a deleted wording never
 *  silently drops the achievement. Archived points still resolve (old versions keep them). */
function pickVariants(points: Point[], selected: Selected[]) {
  const byId = new Map(points.map((p) => [p.id, p]));
  return [...selected]
    .sort((a, b) => a.order - b.order)
    .flatMap((s) => {
      const point = byId.get(s.pointId);
      if (!point) return [];
      const variant = point.variants.find((v) => v.id === s.variantId) ?? point.variants[0];
      // Blank variants (just added, not yet written) render nothing.
      return variant && variant.text.trim() ? [{ text: variant.text, pointId: point.id, variantId: variant.id }] : [];
    });
}

/**
 * library + version -> fully rendered content. Pure: same input, same output.
 * A submitted version with a snapshot renders from the snapshot, so later library
 * edits never change what was sent.
 */
export function resolve(library: Library, version: Version): ResolvedResume {
  if (version.status === "submitted" && version.snapshot) return version.snapshot;

  const sectionsById = new Map(library.sections.map((s) => [s.id, s]));
  const sections: ResolvedSection[] = [];

  for (const sectionId of version.layout.sectionOrder) {
    const section = sectionsById.get(sectionId);
    if (!section) continue;

    if (section.kind === "paragraph") {
      const sel = version.paragraphs.find((p) => p.sectionId === section.id);
      const sentences = pickVariants(section.points, sel?.points ?? []).map((b) => ({ text: b.text.trim(), pointId: b.pointId }));
      if (sentences.length)
        sections.push({ kind: "paragraph", title: section.title, text: sentences.map((x) => x.text).join(" "), sentences });
      continue;
    }

    if (section.kind === "skills") {
      const groupsById = new Map(library.skills.map((g) => [g.id, g]));
      const groups = version.skills.flatMap((sel) => {
        const group = groupsById.get(sel.groupId);
        if (!group) return [];
        const itemsById = new Map(group.items.map((i) => [i.id, i.text]));
        const items = sel.itemIds.flatMap((id) => (itemsById.has(id) ? [itemsById.get(id)!] : []));
        return items.length ? [{ label: group.label, items }] : [];
      });
      if (groups.length) sections.push({ kind: "skills", title: section.title, groups });
      continue;
    }

    const entriesById = new Map(section.entries.map((e) => [e.id, e]));
    const entries = version.entries
      .filter((ve) => ve.included && entriesById.has(ve.entryId))
      .sort((a, b) => a.order - b.order)
      .map((ve) => {
        const e = entriesById.get(ve.entryId)!;
        return {
          entryId: e.id,
          layout: section.entryLayout ?? "role",
          org: e.org,
          title: e.title,
          location: e.location,
          dates: formatDates(e),
          subtitle: e.subtitle,
          bullets: pickVariants(e.points, ve.points),
        };
      });
    if (entries.length) sections.push({ kind: "entries", title: section.title, entries });
  }

  return { header: library.header, sections };
}
