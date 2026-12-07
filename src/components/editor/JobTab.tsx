import { useEffect, useMemo, useRef, useState } from "react";
import { makeCoverageCheck, resumeText, versionKeywords, type Keyword } from "../../lib/keywords";
import { allTags } from "../../lib/libraryOps";
import { resolve } from "../../lib/resolve";
import { useStore } from "../../store/useStore";
import type { Library, Version } from "../../types";

/** Paste a posting; see which of its keywords the selected bullets and skills cover. */
export function JobTab({ library, version }: { library: Library; version: Version }) {
  const changeVersion = useStore((s) => s.changeVersion);
  const setFilter = useStore((s) => s.setFilter);
  const setTab = useStore((s) => s.setTab);
  const readOnly = version.status === "submitted";
  const [draft, setDraftState] = useState(version.jobDescription ?? "");
  const latest = useRef(draft); // read by the blur handler, which can fire before a re-render
  const setDraft = (t: string) => {
    latest.current = t;
    setDraftState(t);
  };
  const [newChip, setNewChip] = useState("");

  // Switching versions (or undo) replaces the text.
  useEffect(() => {
    latest.current = version.jobDescription ?? "";
    setDraftState(latest.current);
  }, [version.id, version.jobDescription]);

  const tags = useMemo(() => allTags(library).map((t) => t.tag), [library]);
  const keywords = useMemo(() => versionKeywords(draft, tags, version.keywords), [draft, tags, version.keywords]);
  const covered = useMemo(() => makeCoverageCheck(resumeText(resolve(library, version))), [library, version]);
  const [have, missing] = useMemo(() => {
    const yes: Keyword[] = [];
    const no: Keyword[] = [];
    for (const k of keywords) (covered(k.term) ? yes : no).push(k);
    return [yes, no];
  }, [keywords, covered]);

  const savePosting = () => {
    const text = latest.current;
    if (text !== (version.jobDescription ?? ""))
      changeVersion((v) => {
        if (text.trim()) v.jobDescription = text;
        else delete v.jobDescription;
      });
  };

  const edits = () => ({ added: [...(version.keywords?.added ?? [])], removed: [...(version.keywords?.removed ?? [])] });
  const removeChip = (k: Keyword) =>
    changeVersion((v) => {
      const e = edits();
      const lower = k.term.toLowerCase();
      if (e.added.some((t) => t.toLowerCase() === lower)) e.added = e.added.filter((t) => t.toLowerCase() !== lower);
      else e.removed.push(k.term);
      v.keywords = e;
    });
  const addChip = () => {
    const term = newChip.trim();
    setNewChip("");
    if (!term || keywords.some((k) => k.term.toLowerCase() === term.toLowerCase())) return;
    changeVersion((v) => {
      const e = edits();
      e.removed = e.removed.filter((t) => t.toLowerCase() !== term.toLowerCase());
      e.added.push(term);
      v.keywords = e;
    });
  };
  const findIt = (k: Keyword) => {
    setFilter({ tags: [], text: k.term });
    setTab("edit");
  };

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-xs font-medium text-neutral-700">Job posting</span>
        <textarea
          value={draft}
          disabled={readOnly}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={savePosting}
          placeholder="Paste the job posting here…"
          className="mt-1 block h-56 w-full resize-y rounded border border-neutral-300 bg-white px-2 py-1.5 text-[13px] leading-snug disabled:bg-neutral-100"
        />
      </label>

      {keywords.length ? (
        <>
          <p className="text-xs text-neutral-600">
            <span className="font-medium">
              {have.length} of {keywords.length}
            </span>{" "}
            keywords appear in your selected bullets and skills. Click a keyword to find wordings that contain it or carry it as a tag.
          </p>
          <ChipGroup title="Missing" tone="missing" items={missing} onClick={findIt} onRemove={readOnly ? undefined : removeChip} />
          <ChipGroup title="Covered" tone="covered" items={have} onClick={findIt} onRemove={readOnly ? undefined : removeChip} />
        </>
      ) : (
        <p className="text-xs text-neutral-500">Keywords appear here once you paste a posting.</p>
      )}

      {!readOnly ? (
        <div className="flex items-center gap-2">
          <input
            value={newChip}
            onChange={(e) => setNewChip(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addChip()}
            placeholder="Add your own keyword…"
            className="w-56 rounded border border-neutral-300 px-2 py-1 text-xs"
          />
          <button type="button" className="text-xs text-neutral-600 hover:text-neutral-900" onClick={addChip}>
            Add
          </button>
          {version.keywords?.removed.length ? (
            <button
              type="button"
              className="ml-auto text-xs text-neutral-500 underline hover:text-neutral-900"
              onClick={() => changeVersion((v) => void (v.keywords = { added: v.keywords?.added ?? [], removed: [] }))}
            >
              Restore {version.keywords.removed.length} removed
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ChipGroup({
  title,
  tone,
  items,
  onClick,
  onRemove,
}: {
  title: string;
  tone: "covered" | "missing";
  items: Keyword[];
  onClick: (k: Keyword) => void;
  onRemove?: (k: Keyword) => void;
}) {
  const look = tone === "covered" ? "border-green-300 bg-green-50 text-green-900" : "border-red-300 bg-red-50 text-red-900";
  return (
    <div>
      <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
        {title} ({items.length})
      </h4>
      <div className="flex flex-wrap gap-1">
        {items.map((k) => (
          <span key={k.term} className={`inline-flex items-center rounded-full border text-xs ${look}`}>
            <button
              type="button"
              className="py-0.5 pl-2 pr-1 hover:underline"
              onClick={() => onClick(k)}
              title={`${k.count ? `${k.count}× in the posting` : "Added by you"}${k.isTag ? " · matches a tag" : ""}. Click to find matching wordings.`}
            >
              {k.term}
              {k.count > 1 ? <span className="ml-1 opacity-60">×{k.count}</span> : null}
              {k.isTag ? <span className="ml-1 opacity-60">#</span> : null}
            </button>
            {onRemove ? (
              <button type="button" className="pr-2 opacity-50 hover:opacity-100" title="Remove this keyword" onClick={() => onRemove(k)}>
                ×
              </button>
            ) : null}
          </span>
        ))}
        {!items.length ? <span className="text-xs text-neutral-400">None</span> : null}
      </div>
    </div>
  );
}
