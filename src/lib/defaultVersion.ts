import { DEFAULT_STYLE, type Library, type Version } from "../types";

const firstVariants = (points: Library["sections"][number]["points"]) =>
  points
    .filter((p) => !p.archived)
    .map((p, i) => ({ pointId: p.id, variantId: p.variants[0].id, order: i }));

/** A version that includes every section, entry and skill, with each point's first variant. */
export function buildDefaultVersion(library: Library, init: { id: string; name: string; now: string }): Version {
  let order = 0;
  return {
    id: init.id,
    name: init.name,
    status: "draft",
    createdAt: init.now,
    updatedAt: init.now,
    layout: { sectionOrder: library.sections.map((s) => s.id) },
    entries: library.sections.flatMap((s) =>
      s.entries.map((e) => ({ entryId: e.id, included: true, order: order++, points: firstVariants(e.points) })),
    ),
    paragraphs: library.sections
      .filter((s) => s.kind === "paragraph")
      .map((s) => ({ sectionId: s.id, points: firstVariants(s.points) })),
    skills: library.skills.map((g) => ({ groupId: g.id, itemIds: g.items.map((i) => i.id) })),
    style: { ...DEFAULT_STYLE },
  };
}
