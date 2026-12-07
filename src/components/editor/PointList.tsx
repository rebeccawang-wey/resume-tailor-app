import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { parseBold, stripMarkup } from "../../lib/format";
import { estimateLines } from "../../lib/measure";
import {
  addPoint,
  addVariant,
  getSelected,
  otherVersionsUsing,
  reorderPoints,
  selectVariant,
  setPointIncluded,
  setPointLabel,
  setVariantText,
  swapVariant,
  type PointCtx,
} from "../../lib/versionOps";
import { isFilterActive, variantMatches } from "../../lib/libraryOps";
import { useStore } from "../../store/useStore";
import type { Point, StyleSettings, Version } from "../../types";
import { Button, DragHandle, Modal, SortableList, useDismiss, type HandleProps } from "../ui";

const now = () => new Date().toISOString();

/** Selected points (sortable, in version order) followed by the unselected ones, plus "+ point". */
export function PointList({ ctx, points, version, readOnly }: { ctx: PointCtx; points: Point[]; version: Version; readOnly: boolean }) {
  const change = useStore((s) => s.change);
  const changeVersion = useStore((s) => s.changeVersion);
  const setEditing = useStore((s) => s.setEditing);

  const selected = getSelected(version, ctx);
  const byId = new Map(points.map((p) => [p.id, p]));
  // Archived points are hidden here but keep rendering in versions that already use them.
  const selectedAll = selected.map((s) => s.pointId).filter((id) => byId.has(id));
  const selectedIds = selectedAll.filter((id) => !byId.get(id)!.archived);
  const archivedInUse = selectedAll.length - selectedIds.length;
  const unselected = points.filter((p) => !p.archived && !selectedAll.includes(p.id));
  const isSentence = ctx.kind === "paragraph";

  const onAdd = () => {
    change((d) => {
      const { pointId, variantId } = addPoint(d.library, ctx, isSentence ? "New sentence" : "New point", now());
      const v = d.currentId ? d.versions[d.currentId] : undefined;
      if (v) {
        setPointIncluded(v, ctx, pointId, variantId, true);
        v.updatedAt = now();
      }
      queueMicrotask(() => setEditing(variantId));
    });
  };

  return (
    <div className="space-y-0.5">
      <SortableList ids={selectedIds} onReorder={(ids) => changeVersion((v) => reorderPoints(v, ctx, ids))} disabled={readOnly}>
        {(id, handle) => {
          const sel = selected.find((s) => s.pointId === id)!;
          return <PointRow point={byId.get(id)!} variantId={sel.variantId} included ctx={ctx} version={version} handle={handle} readOnly={readOnly} />;
        }}
      </SortableList>
      {unselected.map((p) => (
        <PointRow key={p.id} point={p} variantId={p.variants[0].id} included={false} ctx={ctx} version={version} handle={null} readOnly={readOnly} />
      ))}
      {archivedInUse ? (
        <p className="ml-5 text-[11px] text-neutral-400">
          {archivedInUse} archived point{archivedInUse === 1 ? "" : "s"} still shown in this version (unarchive in the Library tab)
        </p>
      ) : null}
      {!readOnly ? (
        <button type="button" className="ml-5 mt-1 text-xs text-neutral-500 hover:text-neutral-900" onClick={onAdd}>
          + {isSentence ? "sentence" : "point"}
        </button>
      ) : null}
    </div>
  );
}

type PendingEdit = { text: string; others: Version[] };

function PointRow({
  point,
  variantId,
  included,
  ctx,
  version,
  handle,
  readOnly,
}: {
  point: Point;
  variantId: string;
  included: boolean;
  ctx: PointCtx;
  version: Version;
  handle: HandleProps | null;
  readOnly: boolean;
}) {
  const change = useStore((s) => s.change);
  const changeVersion = useStore((s) => s.changeVersion);
  const versions = useStore((s) => s.doc.versions);
  const editingVariantId = useStore((s) => s.editingVariantId);
  const setEditing = useStore((s) => s.setEditing);
  const [pending, setPending] = useState<PendingEdit | null>(null);
  const filter = useStore((s) => s.filter);
  const jump = useStore((s) => s.jump);
  const clearJump = useStore((s) => s.clearJump);
  const rowRef = useRef<HTMLDivElement>(null);
  const [flash, setFlash] = useState(false);

  // Clicking this point in the preview: scroll to it, focus it and flash it.
  useEffect(() => {
    if (!jump || jump.pointId !== point.id) return;
    const id = requestAnimationFrame(() => {
      rowRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      rowRef.current?.focus({ preventScroll: true });
      setFlash(true);
      clearJump(); // handled; don't re-trigger if this row remounts
    });
    return () => cancelAnimationFrame(id);
  }, [jump, point.id, clearJump]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(false), 1600);
    return () => clearTimeout(t);
  }, [flash]);

  const filtering = isFilterActive(filter);
  const matchIds = filtering ? point.variants.filter((v) => variantMatches(v, filter, point.label)).map((v) => v.id) : [];
  const dimmed = filtering && matchIds.length === 0;

  const variant = point.variants.find((v) => v.id === variantId) ?? point.variants[0];
  const index = point.variants.indexOf(variant);
  const editing = editingVariantId === variant.id;

  const commitText = (text: string) => {
    setEditing(null);
    if (text === variant.text) return;
    const others = otherVersionsUsing(Object.values(versions), variant.id, version.id);
    if (others.length) setPending({ text, others });
    else change((d) => setVariantText(d.library, variant.id, text, now()));
  };

  const updateEverywhere = () => {
    if (pending) change((d) => setVariantText(d.library, variant.id, pending.text, now()));
    setPending(null);
  };
  const saveAsNew = () => {
    if (!pending) return;
    change((d) => {
      const id = addVariant(d.library, point.id, pending.text, now(), { tags: variant.tags, after: variant.id });
      const v = d.versions[version.id];
      if (included) {
        swapVariant(v, variant.id, id);
        v.updatedAt = now();
      }
    });
    setPending(null);
  };

  // Up/down arrows on a focused row cycle through this point's wordings.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget || readOnly || !included || point.variants.length < 2) return;
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const n = point.variants.length;
    const next = point.variants[(index + (e.key === "ArrowDown" ? 1 : n - 1)) % n];
    changeVersion((v) => selectVariant(v, ctx, point.id, next.id));
  };

  return (
    <div
      ref={rowRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className={`group flex gap-1.5 rounded px-1 py-1 outline-none transition-colors focus:ring-2 focus:ring-blue-300 ${
        included ? "" : "opacity-55"
      } ${dimmed ? "opacity-30" : ""} ${flash ? "bg-yellow-100" : "hover:bg-white"}`}
      data-point-id={point.id}
      title={included && point.variants.length > 1 ? "Focus and press ↑/↓ to switch wording" : undefined}
    >
      <DragHandle handle={handle} />
      <input
        type="checkbox"
        className="mt-[3px]"
        checked={included}
        disabled={readOnly}
        title={included ? "Remove from this version" : "Add to this version"}
        onChange={(e) => changeVersion((v) => setPointIncluded(v, ctx, point.id, variant.id, e.target.checked))}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <PointLabel label={point.label} readOnly={readOnly} onRename={(l) => change((d) => setPointLabel(d.library, point.id, l))} />
          <VariantSwitcher
            point={point}
            index={index}
            matchIds={matchIds}
            readOnly={readOnly}
            onSelect={(id) => changeVersion((v) => selectVariant(v, ctx, point.id, id))}
            onAdd={() =>
              change((d) => {
                const id = addVariant(d.library, point.id, "", now(), { tags: variant.tags });
                const v = d.versions[version.id];
                if (v.status !== "submitted") {
                  selectVariant(v, ctx, point.id, id);
                  v.updatedAt = now();
                }
                queueMicrotask(() => setEditing(id));
              })
            }
          />
        </div>
        <InlineText
          text={variant.text}
          editing={editing && !readOnly}
          onStart={() => !readOnly && setEditing(variant.id)}
          onCommit={commitText}
          onCancel={() => setEditing(null)}
        />
        <TextMeta text={variant.text} style={version.style} sentence={ctx.kind === "paragraph"} />
      </div>
      {pending ? (
        <Modal title="This wording is used in other versions" onClose={() => setPending(null)}>
          <p className="mb-2 text-sm text-neutral-600">
            Used in {pending.others.length} other version{pending.others.length === 1 ? "" : "s"}:{" "}
            {pending.others.map((v) => v.name).join(", ")}.
          </p>
          <div className="flex flex-col gap-2">
            <Button variant="primary" onClick={updateEverywhere} autoFocus>
              Update everywhere (used in {pending.others.length + 1} versions)
            </Button>
            <Button onClick={saveAsNew}>Save as new variant (only this version switches)</Button>
            <Button variant="ghost" onClick={() => setPending(null)}>
              Cancel
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

export function PointLabel({ label, readOnly, onRename }: { label: string; readOnly: boolean; onRename: (l: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <input
        autoFocus
        defaultValue={label}
        className="w-48 rounded border border-neutral-300 px-1 text-xs"
        onBlur={(e) => {
          setEditing(false);
          const l = e.target.value.trim();
          if (l && l !== label) onRename(l);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  return (
    <span
      className="truncate text-xs font-medium text-neutral-700"
      title={readOnly ? label : "Double-click to rename (editor only, never printed)"}
      onDoubleClick={() => !readOnly && setEditing(true)}
    >
      {label}
    </span>
  );
}

function VariantSwitcher({
  point,
  index,
  matchIds,
  readOnly,
  onSelect,
  onAdd,
}: {
  point: Point;
  index: number;
  matchIds: string[];
  readOnly: boolean;
  onSelect: (variantId: string) => void;
  onAdd: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const n = point.variants.length;
  return (
    <div className="relative flex items-center" ref={ref}>
      <button
        type="button"
        className="rounded border border-neutral-200 bg-white px-1.5 text-[11px] text-neutral-600 hover:border-neutral-400"
        onClick={() => setOpen((o) => !o)}
        title="Choose a wording"
      >
        v{index + 1} of {n} ▾
      </button>
      {matchIds.length ? (
        <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800" title="Wordings that match the filter">
          {matchIds.length} match
        </span>
      ) : null}
      {open ? (
        <div className="absolute left-0 top-6 z-30 w-[26rem] rounded-md border border-neutral-200 bg-white p-1 shadow-lg">
          {point.variants.map((v, i) => (
            <button
              type="button"
              key={v.id}
              disabled={readOnly}
              className={`block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-neutral-100 disabled:cursor-default ${
                matchIds.includes(v.id) ? "border-l-2 border-amber-400 bg-amber-50" : i === index ? "bg-neutral-100" : ""
              }`}
              onClick={() => {
                onSelect(v.id);
                setOpen(false);
              }}
            >
              <span className="mr-1 font-medium text-neutral-500">
                {i === index ? "✓ " : ""}v{i + 1}
              </span>
              <span className="text-neutral-800">{firstLine(v.text) || <em className="text-neutral-400">(blank)</em>}</span>
              {v.tags.length ? (
                <span className="mt-0.5 block">
                  {v.tags.map((t) => (
                    <span key={t} className="mr-1 rounded bg-neutral-200 px-1 text-[10px] text-neutral-600">
                      {t}
                    </span>
                  ))}
                </span>
              ) : null}
            </button>
          ))}
          {!readOnly ? (
            <button
              type="button"
              className="mt-1 block w-full rounded border-t border-neutral-100 px-2 py-1.5 text-left text-xs text-neutral-600 hover:bg-neutral-100"
              onClick={() => {
                onAdd();
                setOpen(false);
              }}
            >
              + variant
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const firstLine = (t: string) => {
  const s = stripMarkup(t);
  return s.length > 110 ? s.slice(0, 107) + "…" : s;
};

export function InlineText({
  text,
  editing,
  onStart,
  onCommit,
  onCancel,
}: {
  text: string;
  editing: boolean;
  onStart: () => void;
  onCommit: (t: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const cancelled = useRef(false);
  const [draft, setDraft] = useState(text);

  useEffect(() => {
    if (editing) {
      cancelled.current = false;
      setDraft(text);
    }
  }, [editing, text]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft, editing]);

  useEffect(() => {
    if (editing && ref.current) {
      ref.current.focus();
      ref.current.setSelectionRange(ref.current.value.length, ref.current.value.length);
    }
  }, [editing]);

  if (editing)
    return (
      <textarea
        ref={ref}
        value={draft}
        rows={1}
        className="mt-0.5 block w-full resize-none rounded border border-blue-400 bg-white px-1.5 py-1 text-[13px] leading-snug outline-none"
        onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
        onBlur={() => (cancelled.current ? onCancel() : onCommit(draft.trim()))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === "Escape") {
            cancelled.current = true;
            e.currentTarget.blur();
          }
        }}
      />
    );

  return (
    <div
      role="button"
      tabIndex={0}
      className="mt-0.5 cursor-text rounded px-1.5 py-1 text-[13px] leading-snug text-neutral-900 hover:bg-neutral-100"
      onClick={onStart}
      onKeyDown={(e) => e.key === "Enter" && onStart()}
      title="Click to edit. Use **double asterisks** for bold."
    >
      {text ? (
        parseBold(text).map((r, i) => (r.bold ? <b key={i}>{r.text}</b> : <Fragment key={i}>{r.text}</Fragment>))
      ) : (
        <em className="text-neutral-400">Empty: click to write</em>
      )}
    </div>
  );
}

function TextMeta({ text, style, sentence }: { text: string; style: StyleSettings; sentence: boolean }) {
  const fontsReady = useFontsReady();
  const est = useMemo(() => (fontsReady && !sentence ? estimateLines(text, style) : null), [text, style, sentence, fontsReady]);
  const chars = stripMarkup(text).length;
  // Wrapping onto a new line by only 1-3 words: the cheapest place to save a line.
  const shortWrap = est && est.lines > 1 && est.lastLineWords <= 3 ? est.lastLineWords : 0;
  return (
    <div className="flex items-center gap-2 px-1.5 text-[11px] text-neutral-400">
      <span>
        {chars} chars
        {est ? ` | ${est.lines} line${est.lines === 1 ? "" : "s"}` : ""}
      </span>
      {shortWrap ? (
        <span
          className="rounded bg-amber-100 px-1 text-amber-800"
          title={`Only ${shortWrap} word${shortWrap === 1 ? "" : "s"} on the last line. Trimming a few words would save a whole line.`}
        >
          ↵ {shortWrap} word{shortWrap === 1 ? "" : "s"} on last line
        </span>
      ) : null}
    </div>
  );
}

let fontsReady = false;
function useFontsReady() {
  const [ready, setReady] = useState(fontsReady);
  useEffect(() => {
    if (!ready)
      document.fonts.ready.then(() => {
        fontsReady = true;
        setReady(true);
      });
  }, [ready]);
  return ready;
}
