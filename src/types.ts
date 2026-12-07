// Single source of truth for the data model. TS types are inferred from the zod
// schemas so the files on disk and the code can never drift apart.
import { z } from "zod";

const Id = z.string().min(1);
const IsoDate = z.string(); // ISO timestamp; kept loose so hand edits don't break loading
const YearMonth = z.string().regex(/^\d{4}-\d{2}$/, "expected YYYY-MM");

export const VariantSchema = z.object({
  id: Id,
  text: z.string(), // supports **bold** only
  tags: z.array(z.string()).default([]),
  createdAt: IsoDate,
  updatedAt: IsoDate,
  note: z.string().optional(),
});

export const PointSchema = z.object({
  id: Id,
  label: z.string(), // editor-only name, never rendered
  variants: z.array(VariantSchema).min(1),
  archived: z.boolean().optional(),
});

export const EntrySchema = z.object({
  id: Id,
  org: z.string(),
  title: z.string(),
  location: z.string().optional(),
  start: YearMonth.optional(),
  end: z.union([YearMonth, z.literal("present")]).optional(),
  /** Free-text date shown instead of start/end, e.g. "Ongoing", "Expected Jun. 2028". */
  dateLabel: z.string().optional(),
  subtitle: z.string().optional(),
  points: z.array(PointSchema).default([]),
});

/**
 * How an entry's heading lines are laid out:
 * - education: **org** ........ location / title ........ dates
 * - project:   **org** ........ dates    / *subtitle*
 * - role:      **title** | org ........ dates
 */
export const EntryLayoutSchema = z.enum(["education", "project", "role"]);

export const SectionSchema = z.object({
  id: Id,
  title: z.string(),
  /** entries: entries with bullets; skills: skill groups; paragraph: sentences joined into one paragraph. */
  kind: z.enum(["entries", "skills", "paragraph"]),
  entryLayout: EntryLayoutSchema.optional(),
  entries: z.array(EntrySchema).default([]),
  /** Used by kind = "paragraph": each point is one sentence, variants are alternative wordings. */
  points: z.array(PointSchema).default([]),
});

export const SkillItemSchema = z.object({ id: Id, text: z.string(), tags: z.array(z.string()).default([]) });
export const SkillGroupSchema = z.object({ id: Id, label: z.string(), items: z.array(SkillItemSchema) });

export const ContactSchema = z.object({ label: z.string(), value: z.string(), url: z.string().optional() });

export const LibrarySchema = z.object({
  header: z.object({ name: z.string(), contacts: z.array(ContactSchema) }),
  sections: z.array(SectionSchema),
  skills: z.array(SkillGroupSchema),
});

export const StyleSettingsSchema = z.object({
  fontFamily: z.string(),
  fontSizePt: z.number().min(8).max(14),
  marginIn: z.number().min(0.25).max(1.5),
  lineHeight: z.number().min(0.9).max(2),
  pageSize: z.enum(["Letter", "A4"]),
});

const SelectedPointSchema = z.object({ pointId: Id, variantId: Id, order: z.number() });

// ---- Resolved (render-ready) resume: no ids to look up, only final content ----

export const ResolvedEntrySchema = z.object({
  entryId: z.string().optional(),
  layout: EntryLayoutSchema,
  org: z.string(),
  title: z.string(),
  location: z.string().optional(),
  dates: z.string().optional(),
  subtitle: z.string().optional(),
  bullets: z.array(z.object({ text: z.string(), pointId: z.string().optional(), variantId: z.string().optional() })),
});

export const ResolvedSectionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("entries"), title: z.string(), entries: z.array(ResolvedEntrySchema) }),
  z.object({
    kind: z.literal("paragraph"),
    title: z.string(),
    text: z.string(),
    /** The sentences that make up `text`, so the preview can map clicks back to points. */
    sentences: z.array(z.object({ text: z.string(), pointId: z.string().optional() })).optional(),
  }),
  z.object({
    kind: z.literal("skills"),
    title: z.string(),
    groups: z.array(z.object({ label: z.string(), items: z.array(z.string()) })),
  }),
]);

export const ResolvedResumeSchema = z.object({
  header: z.object({ name: z.string(), contacts: z.array(ContactSchema) }),
  sections: z.array(ResolvedSectionSchema),
});

export const VersionSchema = z.object({
  id: Id,
  name: z.string(),
  company: z.string().optional(),
  role: z.string().optional(),
  jobDescription: z.string().optional(),
  /** Your edits to the auto-extracted posting keywords (the auto list is recomputed from the text). */
  keywords: z.object({ added: z.array(z.string()), removed: z.array(z.string()) }).optional(),
  status: z.enum(["draft", "submitted"]),
  submittedAt: IsoDate.optional(),
  createdAt: IsoDate,
  updatedAt: IsoDate,
  layout: z.object({ sectionOrder: z.array(Id) }),
  entries: z.array(
    z.object({
      entryId: Id,
      included: z.boolean(),
      order: z.number(),
      points: z.array(SelectedPointSchema),
    }),
  ),
  /** Selected sentences for paragraph sections (e.g. Profile). */
  paragraphs: z.array(z.object({ sectionId: Id, points: z.array(SelectedPointSchema) })).default([]),
  skills: z.array(z.object({ groupId: Id, itemIds: z.array(Id) })),
  style: StyleSettingsSchema,
  snapshot: ResolvedResumeSchema.optional(),
});

export type Variant = z.infer<typeof VariantSchema>;
export type Point = z.infer<typeof PointSchema>;
export type Entry = z.infer<typeof EntrySchema>;
export type EntryLayout = z.infer<typeof EntryLayoutSchema>;
export type Section = z.infer<typeof SectionSchema>;
export type SkillGroup = z.infer<typeof SkillGroupSchema>;
export type Library = z.infer<typeof LibrarySchema>;
export type StyleSettings = z.infer<typeof StyleSettingsSchema>;
export type Version = z.infer<typeof VersionSchema>;
export type ResolvedEntry = z.infer<typeof ResolvedEntrySchema>;
export type ResolvedSection = z.infer<typeof ResolvedSectionSchema>;
export type ResolvedResume = z.infer<typeof ResolvedResumeSchema>;

export const DEFAULT_STYLE: StyleSettings = {
  fontFamily: "Carlito",
  fontSizePt: 9.5,
  marginIn: 0.6,
  lineHeight: 1.22,
  pageSize: "Letter",
};

/** Turn a zod error into one readable message that names the file and the field. */
export function formatZodError(file: string, err: z.ZodError): string {
  const lines = err.issues.slice(0, 8).map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`);
  return `${file} is invalid:\n${lines.join("\n")}`;
}
