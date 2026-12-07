import { useEffect, useRef, useState } from "react";
import { formatDates } from "../../lib/format";
import { reorderEntries, reorderSections, setEntryIncluded, setSectionIncluded, setSkillGroup, setSkillItem } from "../../lib/versionOps";
import { isFilterActive, pointMatches } from "../../lib/libraryOps";
import { useStore } from "../../store/useStore";
import type { Entry, Library, Section, Version } from "../../types";
import { DragHandle, SortableList, type HandleProps } from "../ui";
import { PointList } from "./PointList";

/** Sections as collapsible groups: included ones (sortable, in version order), then excluded ones. */
export function EditTab({ library, version }: { library: Library; version: Version }) {
  const changeVersion = useStore((s) => s.changeVersion);
  const readOnly = version.status === "submitted";
  const byId = new Map(library.sections.map((s) => [s.id, s]));
  const includedIds = version.layout.sectionOrder.filter((id) => byId.has(id));
  const excluded = library.sections.filter((s) => !includedIds.includes(s.id));

  return (
    <div className="space-y-1.5">
      <SortableList ids={includedIds} onReorder={(ids) => changeVersion((v) => reorderSections(v, ids))} disabled={readOnly}>
        {(id, handle) => <SectionBlock section={byId.get(id)!} library={library} version={version} included handle={handle} readOnly={readOnly} />}
      </SortableList>
      {excluded.map((s) => (
        <SectionBlock key={s.id} section={s} library={library} version={version} included={false} handle={null} readOnly={readOnly} />
      ))}
    </div>
  );
}

/** Open (and for entries, scroll to) a block when the preview asks to jump to something inside it. */
function useOpenOnJump(contains: (t: { pointId?: string; entryId?: string }) => boolean, setOpen: (o: boolean) => void) {
  const jump = useStore((s) => s.jump);
  const containsRef = useRef(contains);
  containsRef.current = contains;
  useEffect(() => {
    if (jump && containsRef.current(jump)) setOpen(true);
  }, [jump, setOpen]);
  return jump;
}

function SectionBlock({
  section,
  library,
  version,
  included,
  handle,
  readOnly,
}: {
  section: Section;
  library: Library;
  version: Version;
  included: boolean;
  handle: HandleProps | null;
  readOnly: boolean;
}) {
  const changeVersion = useStore((s) => s.changeVersion);
  const [open, setOpen] = useState(included);
  useOpenOnJump(
    (t) =>
      section.points.some((p) => p.id === t.pointId) ||
      section.entries.some((e) => e.id === t.entryId || e.points.some((p) => p.id === t.pointId)),
    setOpen,
  );

  return (
    <div className={`rounded-md border border-neutral-200 bg-neutral-50 ${included ? "" : "opacity-60"}`}>
      <div className="flex items-center gap-1.5 px-2 py-1.5">
        <DragHandle handle={handle} title="Drag to reorder sections" />
        <input
          type="checkbox"
          checked={included}
          disabled={readOnly}
          title={included ? "Hide this section" : "Show this section"}
          onChange={(e) => changeVersion((v) => setSectionIncluded(v, section.id, e.target.checked))}
        />
        <button type="button" className="flex flex-1 items-center gap-1 text-left text-xs font-semibold uppercase tracking-wide" onClick={() => setOpen((o) => !o)}>
          <span className="w-3 text-neutral-500">{open ? "▾" : "▸"}</span>
          {section.title}
        </button>
      </div>
      {open ? (
        <div className="border-t border-neutral-200 px-2 pb-2 pt-1.5">
          {section.kind === "entries" ? (
            <EntryList section={section} version={version} readOnly={readOnly} />
          ) : section.kind === "paragraph" ? (
            <PointList ctx={{ kind: "paragraph", sectionId: section.id }} points={section.points} version={version} readOnly={readOnly} />
          ) : (
            <SkillsEditor library={library} version={version} readOnly={readOnly} />
          )}
        </div>
      ) : null}
    </div>
  );
}

function EntryList({ section, version, readOnly }: { section: Section; version: Version; readOnly: boolean }) {
  const changeVersion = useStore((s) => s.changeVersion);
  const rec = (id: string) => version.entries.find((e) => e.entryId === id);
  const ordered = [...section.entries].sort((a, b) => (rec(a.id)?.order ?? Infinity) - (rec(b.id)?.order ?? Infinity));
  const byId = new Map(section.entries.map((e) => [e.id, e]));
  return (
    <div className="space-y-1">
      <SortableList ids={ordered.map((e) => e.id)} onReorder={(ids) => changeVersion((v) => reorderEntries(v, ids))} disabled={readOnly}>
        {(id, handle) => (
          <EntryCard
            entry={byId.get(id)!}
            orgFirst={section.entryLayout !== "role"}
            version={version}
            included={!!rec(id)?.included}
            handle={handle}
            readOnly={readOnly}
          />
        )}
      </SortableList>
    </div>
  );
}

function EntryCard({
  entry,
  orgFirst,
  version,
  included,
  handle,
  readOnly,
}: {
  entry: Entry;
  orgFirst: boolean;
  version: Version;
  included: boolean;
  handle: HandleProps | null;
  readOnly: boolean;
}) {
  const changeVersion = useStore((s) => s.changeVersion);
  const filter = useStore((s) => s.filter);
  const [open, setOpen] = useState(included);
  const [flash, setFlash] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const jump = useOpenOnJump((t) => t.entryId === entry.id || entry.points.some((p) => p.id === t.pointId), setOpen);
  // A click on the entry heading in the preview scrolls here and flashes the card.
  useEffect(() => {
    if (!jump || jump.entryId !== entry.id) return;
    const id = requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      setFlash(true);
      useStore.getState().clearJump();
    });
    return () => cancelAnimationFrame(id);
  }, [jump, entry.id]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(false), 1600);
    return () => clearTimeout(t);
  }, [flash]);
  const noMatch = isFilterActive(filter) && !entry.points.some((p) => !p.archived && pointMatches(p, filter));
  const dates = formatDates(entry);
  const [primary, secondary] = orgFirst ? [entry.org, entry.title] : [entry.title, entry.org];
  return (
    <div
      ref={cardRef}
      className={`rounded border bg-white transition-colors ${flash ? "border-yellow-400 bg-yellow-50" : "border-neutral-200"} ${
        included ? "" : "opacity-60"
      } ${noMatch ? "opacity-40" : ""}`}
    >
      <div className="flex items-start gap-1.5 px-1.5 py-1.5">
        <DragHandle handle={handle} title="Drag to reorder entries" />
        <input
          type="checkbox"
          className="mt-[3px]"
          checked={included}
          disabled={readOnly}
          title={included ? "Remove this entry from the version" : "Add this entry to the version"}
          onChange={(e) => {
            const on = e.target.checked;
            changeVersion((v) => setEntryIncluded(v, entry.id, on, entry.points));
            if (on) setOpen(true);
          }}
        />
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen((o) => !o)}>
          <div className="flex items-baseline gap-1 text-[13px]">
            <span className="w-3 shrink-0 text-xs text-neutral-500">{open ? "▾" : "▸"}</span>
            <span className="truncate font-medium">{primary || secondary}</span>
            {primary && secondary ? <span className="truncate text-neutral-500">· {secondary}</span> : null}
          </div>
          {dates ? <div className="pl-4 text-[11px] text-neutral-400">{dates}</div> : null}
        </button>
      </div>
      {open ? (
        <div className="border-t border-neutral-100 px-1 pb-1.5 pt-1">
          <PointList ctx={{ kind: "entry", entryId: entry.id }} points={entry.points} version={version} readOnly={readOnly} />
        </div>
      ) : null}
    </div>
  );
}

function SkillsEditor({ library, version, readOnly }: { library: Library; version: Version; readOnly: boolean }) {
  const changeVersion = useStore((s) => s.changeVersion);
  return (
    <div className="space-y-2">
      {library.skills.map((g) => {
        const chosen = new Set(version.skills.find((s) => s.groupId === g.id)?.itemIds ?? []);
        const all = g.items.length > 0 && g.items.every((i) => chosen.has(i.id));
        return (
          <div key={g.id}>
            <label className="flex items-center gap-1.5 text-xs font-medium">
              <input
                type="checkbox"
                checked={all}
                disabled={readOnly}
                ref={(el) => {
                  if (el) el.indeterminate = !all && chosen.size > 0;
                }}
                onChange={(e) => changeVersion((v, lib) => setSkillGroup(v, lib, g.id, e.target.checked))}
              />
              {g.label}
            </label>
            <div className="mt-1 flex flex-wrap gap-1 pl-5">
              {g.items.map((i) => {
                const on = chosen.has(i.id);
                return (
                  <button
                    type="button"
                    key={i.id}
                    disabled={readOnly}
                    onClick={() => changeVersion((v, lib) => setSkillItem(v, lib, g.id, i.id, !on))}
                    className={`rounded-full border px-2 py-0.5 text-xs ${
                      on ? "border-neutral-800 bg-neutral-800 text-white" : "border-neutral-300 bg-white text-neutral-500 line-through"
                    }`}
                  >
                    {i.text}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
