import { useMemo, useState } from "react";
import { allTags, isFilterActive, normTag, variantMatches } from "../../lib/libraryOps";
import { useStore } from "../../store/useStore";
import type { Library } from "../../types";
import { useDismiss } from "../ui";

/** Tag chips + text search, shared by the Edit and Library tabs. Never changes selections. */
export function FilterBar({ library }: { library: Library }) {
  const filter = useStore((s) => s.filter);
  const setFilter = useStore((s) => s.setFilter);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useDismiss(open, () => setOpen(false));
  const tags = useMemo(() => allTags(library), [library]);

  const matchCount = useMemo(() => {
    if (!isFilterActive(filter)) return null;
    let n = 0;
    for (const s of library.sections)
      for (const p of [...s.points, ...s.entries.flatMap((e) => e.points)])
        if (!p.archived) for (const v of p.variants) if (variantMatches(v, filter, p.label)) n++;
    return n;
  }, [library, filter]);

  const addTag = (t: string) => {
    const tag = normTag(t);
    if (tag && !filter.tags.includes(tag)) setFilter({ tags: [...filter.tags, tag] });
    setQ("");
    setOpen(false);
  };
  const options = tags.filter((t) => !filter.tags.includes(t.tag) && t.tag.includes(normTag(q)));

  return (
    <div className="mb-3 space-y-1.5 rounded-md border border-neutral-200 bg-white p-2">
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <span className="mr-1 text-neutral-500">Filter tags:</span>
        {filter.tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">
            {t}
            <button
              type="button"
              className="text-amber-700 hover:text-amber-950"
              title={`Remove ${t}`}
              onClick={() => setFilter({ tags: filter.tags.filter((x) => x !== t) })}
            >
              ×
            </button>
          </span>
        ))}
        <div className="relative" ref={ref}>
          <button
            type="button"
            className="rounded-full border border-dashed border-neutral-300 px-2 py-0.5 text-neutral-600 hover:border-neutral-500"
            onClick={() => setOpen((o) => !o)}
          >
            + tag
          </button>
          {open ? (
            <div className="absolute left-0 top-7 z-30 w-60 rounded-md border border-neutral-200 bg-white p-1.5 shadow-lg">
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && options[0] && addTag(options[0].tag)}
                placeholder="Find a tag…"
                className="mb-1 w-full rounded border border-neutral-300 px-2 py-1 text-xs"
              />
              <div className="max-h-64 overflow-auto">
                {options.map((t) => (
                  <button
                    type="button"
                    key={t.tag}
                    className="flex w-full justify-between rounded px-2 py-1 text-left hover:bg-neutral-100"
                    onClick={() => addTag(t.tag)}
                  >
                    <span>{t.tag}</span>
                    <span className="text-neutral-400">{t.count}</span>
                  </button>
                ))}
                {!options.length ? <p className="px-2 py-1 text-neutral-400">No tags match.</p> : null}
              </div>
            </div>
          ) : null}
        </div>
        {isFilterActive(filter) ? (
          <>
            <span className="ml-auto text-neutral-500">
              {matchCount} matching variant{matchCount === 1 ? "" : "s"}
            </span>
            <button type="button" className="text-neutral-500 underline hover:text-neutral-900" onClick={() => setFilter({ tags: [], text: "" })}>
              Clear
            </button>
          </>
        ) : null}
      </div>
      <input
        value={filter.text}
        onChange={(e) => setFilter({ text: e.target.value })}
        onKeyDown={(e) => e.key === "Escape" && setFilter({ text: "" })}
        placeholder="Search bullets…"
        className="w-full rounded border border-neutral-300 px-2 py-1 text-sm"
      />
    </div>
  );
}
