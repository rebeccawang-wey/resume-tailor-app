import { useMemo, useState } from "react";
import { formatDates } from "../../lib/format";
import {
  addEntry,
  allTags,
  deleteVariant,
  isFilterActive,
  mergePoints,
  mergeTargets,
  normTag,
  pointMatches,
  setPointArchived,
  setVariantNote,
  setVariantTags,
  updateEntry,
  variantMatches,
  versionsUsingPoint,
  versionsUsingVariant,
  type EntryPatch,
} from "../../lib/libraryOps";
import { addPoint, addVariant, setPointLabel, setVariantText, type PointCtx } from "../../lib/versionOps";
import { useStore } from "../../store/useStore";
import type { Entry, Library, Point, Section, Variant, Version } from "../../types";
import { Button, Modal } from "../ui";
import { InlineText, PointLabel } from "./PointList";

const now = () => new Date().toISOString();

/** Browse and edit everything in the library, including content no version uses. */
export function LibraryTab({ library }: { library: Library }) {
  const filter = useStore((s) => s.filter);
  const versions = useStore((s) => s.doc.versions);
  const [showArchived, setShowArchived] = useState(false);
  const versionList = useMemo(() => Object.values(versions), [versions]);
  const filtering = isFilterActive(filter);

  const visiblePoints = (points: Point[]) =>
    points.filter((p) => (showArchived || !p.archived) && (!filtering || pointMatches(p, filter)));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-neutral-500">
        <span>Edits here apply to every version that uses the wording.</span>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Show archived
        </label>
      </div>
      {library.sections.map((section) => (
        <LibrarySection
          key={section.id}
          section={section}
          library={library}
          versions={versionList}
          visiblePoints={visiblePoints}
          filtering={filtering}
        />
      ))}
    </div>
  );
}

function LibrarySection({
  section,
  library,
  versions,
  visiblePoints,
  filtering,
}: {
  section: Section;
  library: Library;
  versions: Version[];
  visiblePoints: (p: Point[]) => Point[];
  filtering: boolean;
}) {
  const change = useStore((s) => s.change);
  const setEditing = useStore((s) => s.setEditing);

  const addTo = (ctx: PointCtx) =>
    change((d) => {
      const { variantId } = addPoint(d.library, ctx, ctx.kind === "paragraph" ? "New sentence" : "New point", now());
      queueMicrotask(() => setEditing(variantId));
    });

  if (section.kind === "skills")
    return filtering ? null : (
      <SectionShell title={section.title}>
        <p className="text-xs text-neutral-500">
          {library.skills.length} skill groups. Choose which items appear in each version on the Edit tab; add or rename skills in{" "}
          <code>data/library.json</code> for now.
        </p>
      </SectionShell>
    );

  if (section.kind === "paragraph") {
    const pts = visiblePoints(section.points);
    if (filtering && !pts.length) return null;
    return (
      <SectionShell title={section.title}>
        <PointGroup points={pts} library={library} versions={versions} />
        {!filtering ? <AddButton onClick={() => addTo({ kind: "paragraph", sectionId: section.id })}>+ sentence</AddButton> : null}
      </SectionShell>
    );
  }

  const entries = section.entries.map((e) => ({ e, pts: visiblePoints(e.points) })).filter((x) => !filtering || x.pts.length);
  if (filtering && !entries.length) return null;
  return (
    <SectionShell title={section.title}>
      <div className="space-y-2">
        {entries.map(({ e, pts }) => (
          <div key={e.id} className="rounded border border-neutral-200 bg-white">
            <EntryHeader entry={e} />
            <div className="px-2 pb-2">
              <PointGroup points={pts} library={library} versions={versions} />
              {!filtering ? <AddButton onClick={() => addTo({ kind: "entry", entryId: e.id })}>+ point</AddButton> : null}
            </div>
          </div>
        ))}
      </div>
      {!filtering ? (
        <AddButton
          onClick={() =>
            change((d) => {
              addEntry(d.library, section.id);
            })
          }
        >
          + entry
        </AddButton>
      ) : null}
    </SectionShell>
  );
}

function SectionShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-neutral-200 bg-neutral-50 p-2">
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-neutral-700">{title}</h3>
      {children}
    </section>
  );
}

const AddButton = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
  <button type="button" className="mt-1.5 text-xs text-neutral-500 hover:text-neutral-900" onClick={onClick}>
    {children}
  </button>
);

function PointGroup({ points, library, versions }: { points: Point[]; library: Library; versions: Version[] }) {
  if (!points.length) return <p className="py-1 text-xs text-neutral-400">No points yet.</p>;
  return (
    <div className="divide-y divide-neutral-100">
      {points.map((p) => (
        <LibraryPoint key={p.id} point={p} library={library} versions={versions} />
      ))}
    </div>
  );
}

// ---------- entry header + details form ----------

function EntryHeader({ entry }: { entry: Entry }) {
  const [open, setOpen] = useState(false);
  const dates = formatDates(entry);
  return (
    <div className="border-b border-neutral-100 px-2 py-1.5">
      <div className="flex items-baseline gap-2 text-[13px]">
        <span className="font-medium">{entry.org || "(no organization)"}</span>
        {entry.title ? <span className="truncate text-neutral-500">{entry.title}</span> : null}
        <span className="ml-auto shrink-0 text-[11px] text-neutral-400">{dates}</span>
        <button type="button" className="shrink-0 text-[11px] text-neutral-500 underline hover:text-neutral-900" onClick={() => setOpen((o) => !o)}>
          {open ? "Done" : "Edit details"}
        </button>
      </div>
      {open ? <EntryForm entry={entry} /> : null}
    </div>
  );
}

function EntryForm({ entry }: { entry: Entry }) {
  const change = useStore((s) => s.change);
  const save = (patch: EntryPatch) => change((d) => updateEntry(d.library, entry.id, patch));
  const text = (key: keyof EntryPatch, label: string, placeholder = "") => (
    <label className="block">
      <span className="text-[11px] text-neutral-500">{label}</span>
      <input
        key={`${entry.id}-${key}-${entry[key] ?? ""}`}
        defaultValue={entry[key] ?? ""}
        placeholder={placeholder}
        className="w-full rounded border border-neutral-300 px-2 py-1 text-sm"
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={(e) => e.target.value.trim() !== (entry[key] ?? "") && save({ [key]: e.target.value })}
      />
    </label>
  );
  const present = entry.end === "present";
  return (
    <div className="mt-2 grid grid-cols-2 gap-2 pb-1">
      {text("org", "Organization / project name")}
      {text("title", "Title / role / course")}
      {text("subtitle", "Subtitle", "e.g. Python, SQL")}
      {text("location", "Location", "e.g. Chicago, IL")}
      <label className="block">
        <span className="text-[11px] text-neutral-500">Start</span>
        <input
          type="month"
          value={entry.start ?? ""}
          className="w-full rounded border border-neutral-300 px-2 py-1 text-sm"
          onChange={(e) => save({ start: e.target.value })}
        />
      </label>
      <div>
        <span className="text-[11px] text-neutral-500">End</span>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={present ? "" : (entry.end ?? "")}
            disabled={present}
            className="w-full rounded border border-neutral-300 px-2 py-1 text-sm disabled:bg-neutral-100"
            onChange={(e) => save({ end: e.target.value })}
          />
          <label className="flex shrink-0 items-center gap-1 text-xs">
            <input type="checkbox" checked={present} onChange={(e) => save({ end: e.target.checked ? "present" : "" })} />
            Present
          </label>
        </div>
      </div>
      <div className="col-span-2">{text("dateLabel", "Date text (overrides start/end)", "e.g. Ongoing, Expected Jun. 2028")}</div>
    </div>
  );
}

// ---------- points ----------

function LibraryPoint({ point, library, versions }: { point: Point; library: Library; versions: Version[] }) {
  const change = useStore((s) => s.change);
  const setEditing = useStore((s) => s.setEditing);
  const filter = useStore((s) => s.filter);
  const [merging, setMerging] = useState(false);
  const filtering = isFilterActive(filter);
  const used = versionsUsingPoint(versions, point.id).length;
  const shown = filtering ? point.variants.filter((v) => variantMatches(v, filter, point.label)) : point.variants;
  const hidden = point.variants.length - shown.length;

  return (
    <div className={`py-2 ${point.archived ? "opacity-60" : ""}`} data-library-point={point.id}>
      <div className="flex flex-wrap items-center gap-2">
        <PointLabel label={point.label} readOnly={false} onRename={(l) => change((d) => setPointLabel(d.library, point.id, l))} />
        {point.archived ? <span className="rounded bg-neutral-200 px-1.5 text-[10px] uppercase text-neutral-600">archived</span> : null}
        <span className="text-[11px] text-neutral-400">
          {point.variants.length} wording{point.variants.length === 1 ? "" : "s"} · used in {used} version{used === 1 ? "" : "s"}
        </span>
        <div className="ml-auto flex gap-1">
          <Button
            variant="ghost"
            className="!px-1.5 !py-0 text-xs"
            onClick={() =>
              change((d) => {
                const id = addVariant(d.library, point.id, "", now(), { tags: point.variants.at(-1)?.tags });
                queueMicrotask(() => setEditing(id));
              })
            }
          >
            + variant
          </Button>
          <Button variant="ghost" className="!px-1.5 !py-0 text-xs" onClick={() => setMerging(true)} disabled={!mergeTargets(library, point.id).length}>
            Merge…
          </Button>
          <Button
            variant="ghost"
            className="!px-1.5 !py-0 text-xs"
            title={point.archived ? "Show this point in the Edit tab again" : "Hide from the Edit tab; versions that use it keep it"}
            onClick={() => change((d) => setPointArchived(d.library, point.id, !point.archived))}
          >
            {point.archived ? "Unarchive" : "Archive"}
          </Button>
        </div>
      </div>
      <div className="mt-1 space-y-1.5">
        {shown.map((v) => (
          <LibraryVariant key={v.id} variant={v} index={point.variants.indexOf(v)} point={point} library={library} versions={versions} />
        ))}
        {hidden ? <p className="pl-6 text-[11px] text-neutral-400">+ {hidden} other wording{hidden === 1 ? "" : "s"} not matching the filter</p> : null}
      </div>
      {merging ? <MergeDialog point={point} library={library} versions={versions} onClose={() => setMerging(false)} /> : null}
    </div>
  );
}

function MergeDialog({ point, library, versions, onClose }: { point: Point; library: Library; versions: Version[]; onClose: () => void }) {
  const change = useStore((s) => s.change);
  const targets = mergeTargets(library, point.id);
  const [into, setInto] = useState(targets[0]?.id ?? "");
  const affected = versionsUsingPoint(versions, point.id).length;
  return (
    <Modal title={`Merge “${point.label}”`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-neutral-600">
          {point.variants.length === 1 ? "Its wording moves" : `Its ${point.variants.length} wordings move`} into the point you pick, and “{point.label}” is
          removed.
          {affected
            ? ` ${affected === 1 ? "The version" : `The ${affected} versions`} using it will show the merged point with the same wording (or keep the target's wording if they already include both).`
            : ""}
        </p>
        <label className="block">
          <span className="text-xs text-neutral-600">Merge into</span>
          <select className="w-full rounded border border-neutral-300 px-2 py-1" value={into} onChange={(e) => setInto(e.target.value)}>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} ({t.variants.length} wording{t.variants.length === 1 ? "" : "s"})
              </option>
            ))}
          </select>
        </label>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!into}
            onClick={() => {
              change((d) => {
                mergePoints(d.library, Object.values(d.versions), point.id, into);
              });
              onClose();
            }}
          >
            Merge
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ---------- variants ----------

function LibraryVariant({
  variant,
  index,
  point,
  library,
  versions,
}: {
  variant: Variant;
  index: number;
  point: Point;
  library: Library;
  versions: Version[];
}) {
  const change = useStore((s) => s.change);
  const editingVariantId = useStore((s) => s.editingVariantId);
  const setEditing = useStore((s) => s.setEditing);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const users = versionsUsingVariant(versions, variant.id);

  const doDelete = () => {
    change((d) => {
      deleteVariant(d.library, Object.values(d.versions), variant.id);
    });
    setConfirmDelete(false);
  };

  return (
    <div className="flex gap-2 rounded px-1 py-1 hover:bg-neutral-50">
      <span className="w-6 shrink-0 pt-1 text-[11px] font-medium text-neutral-400">v{index + 1}</span>
      <div className="min-w-0 flex-1">
        <InlineText
          text={variant.text}
          editing={editingVariantId === variant.id}
          onStart={() => setEditing(variant.id)}
          onCancel={() => setEditing(null)}
          onCommit={(t) => {
            setEditing(null);
            if (t !== variant.text) change((d) => setVariantText(d.library, variant.id, t, now()));
          }}
        />
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1.5">
          <TagEditor tags={variant.tags} library={library} onChange={(tags) => change((d) => setVariantTags(d.library, variant.id, tags, now()))} />
          <NoteField note={variant.note} onChange={(n) => change((d) => setVariantNote(d.library, variant.id, n, now()))} />
          <span className="text-[11px] text-neutral-400" title={users.map((v) => v.name).join("\n")}>
            {users.length ? `in ${users.length} version${users.length === 1 ? "" : "s"}` : "unused"}
          </span>
          <button
            type="button"
            className="text-[11px] text-neutral-400 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-neutral-400"
            disabled={point.variants.length <= 1}
            title={point.variants.length <= 1 ? "A point needs at least one wording. Archive the point instead." : "Delete this wording"}
            onClick={() => (users.length ? setConfirmDelete(true) : doDelete())}
          >
            Delete
          </button>
        </div>
      </div>
      {confirmDelete ? (
        <Modal title="Delete this wording?" onClose={() => setConfirmDelete(false)}>
          <p className="mb-3 text-sm text-neutral-600">
            It’s used in {users.length} version{users.length === 1 ? "" : "s"} ({users.map((v) => v.name).join(", ")}). They’ll switch to{" "}
            {index === 0 ? "the next" : "the first"} wording of “{point.label}”. You can undo this with ⌘Z.
          </p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button variant="primary" onClick={doDelete}>
              Delete
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function TagEditor({ tags, library, onChange }: { tags: string[]; library: Library; onChange: (t: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const known = useMemo(() => allTags(library).map((t) => t.tag), [library]);
  const listId = "known-tags";
  const commit = () => {
    const add = draft.split(",").map(normTag).filter(Boolean);
    if (add.length) onChange([...tags, ...add]);
    setDraft("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1">
      {tags.map((t) => (
        <span key={t} className="inline-flex items-center gap-0.5 rounded bg-neutral-200 px-1.5 text-[10px] text-neutral-700">
          {t}
          <button type="button" className="text-neutral-500 hover:text-neutral-900" title={`Remove ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      <input
        value={draft}
        list={listId}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
        placeholder="+ tag"
        className="w-16 rounded border border-transparent bg-transparent px-1 text-[11px] hover:border-neutral-300 focus:w-28 focus:border-neutral-300 focus:bg-white"
      />
      <datalist id={listId}>
        {known.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
    </div>
  );
}

function NoteField({ note, onChange }: { note?: string; onChange: (n: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <input
        autoFocus
        defaultValue={note ?? ""}
        placeholder="Note, e.g. wrote for quant roles"
        className="w-48 rounded border border-neutral-300 px-1 text-[11px]"
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setEditing(false);
        }}
        onBlur={(e) => {
          setEditing(false);
          if (e.target.value.trim() !== (note ?? "")) onChange(e.target.value);
        }}
      />
    );
  return (
    <button type="button" className="text-[11px] italic text-neutral-400 hover:text-neutral-700" onClick={() => setEditing(true)}>
      {note ? `“${note}”` : "+ note"}
    </button>
  );
}
