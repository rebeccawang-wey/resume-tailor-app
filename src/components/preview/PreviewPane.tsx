import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toPlainText } from "../../lib/plainText";
import { useStore } from "../../store/useStore";
import type { ResolvedResume, StyleSettings } from "../../types";
import { ResumeTemplate, pageMetrics } from "./ResumeTemplate";

type Measure = { pages: number; overflowLines: number; breaks: number[] };
const ZOOM_KEY = "resume-tailor:zoom";

/** Right panel: the resume at true page size, with zoom, page counter, dashed page-break lines and export. */
export function PreviewPane({ resume, style, onExport }: { resume: ResolvedResume; style: StyleSettings; onExport: () => void }) {
  const pageRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoomState] = useState(() => {
    try {
      return Number(localStorage.getItem(ZOOM_KEY)) || 1;
    } catch {
      return 1;
    }
  });
  const setZoom = (z: number) => {
    setZoomState(z);
    try {
      localStorage.setItem(ZOOM_KEY, String(z));
    } catch {
      /* ignore */
    }
  };
  const [m, setM] = useState<Measure>({ pages: 1, overflowLines: 0, breaks: [] });
  const { widthPx, heightPx, topPad, bottomPad, usable } = pageMetrics(style);

  useLayoutEffect(() => {
    const el = pageRef.current?.querySelector<HTMLElement>(".resume");
    if (!el) return;
    const measure = () => {
      // offsetHeight ignores the zoom transform, so this is the real layout size.
      const content = el.offsetHeight - topPad - bottomPad;
      const pages = Math.max(1, Math.ceil((content - 0.5) / usable));
      const linePx = (style.fontSizePt * style.lineHeight * 96) / 72;
      setM({
        pages,
        overflowLines: Math.max(0, Math.ceil((content - usable - 0.5) / linePx)),
        breaks: Array.from({ length: pages - 1 }, (_, i) => topPad + (i + 1) * usable),
      });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    document.fonts.ready.then(measure);
    return () => ro.disconnect();
  }, [resume, style, topPad, bottomPad, usable]);

  // Clicking a bullet, sentence or entry heading jumps to it in the editor (not when selecting text).
  const onPageClick = (e: React.MouseEvent) => {
    if (!window.getSelection()?.isCollapsed) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-point-id], [data-entry-id]");
    if (!el) return;
    const { pointId, entryId } = el.dataset;
    useStore.getState().jumpTo(pointId ? { pointId } : { entryId });
  };

  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const copyText = async () => {
    const text = toPlainText(resume);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = legacyCopy(text); // clipboard API blocked (permissions, embedded browser)
    }
    setCopied(ok ? "ok" : "fail");
    setTimeout(() => setCopied(null), 1800);
  };

  const over = m.pages > 1;
  const totalH = Math.max(heightPx, m.pages * usable + topPad + bottomPad);
  const step = (d: number) => setZoom(Math.min(2, Math.max(0.4, +(zoom + d).toFixed(1))));

  return (
    <div className="flex h-full flex-col bg-neutral-200">
      <div className="flex items-center gap-3 border-b border-neutral-300 bg-white px-4 py-1.5 text-sm">
        <span
          className={over ? "rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-700" : "text-neutral-700"}
          title={over ? "Content runs past one page" : "Fits on one page"}
        >
          Page 1 of {m.pages}
          {over ? ` · ${m.overflowLines} line${m.overflowLines === 1 ? "" : "s"} over` : ""}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" className="rounded px-2 py-0.5 hover:bg-neutral-100" onClick={() => step(-0.1)} title="Zoom out">
            −
          </button>
          <button type="button" className="w-12 text-center tabular-nums" onClick={() => setZoom(1)} title="Reset to 100%">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" className="rounded px-2 py-0.5 hover:bg-neutral-100" onClick={() => step(0.1)} title="Zoom in">
            +
          </button>
        </div>
        <button
          type="button"
          className="rounded border border-neutral-300 px-2.5 py-1 text-xs hover:bg-neutral-100"
          onClick={copyText}
          title="Copy the resume as plain text, for portals that ask you to paste it"
        >
          {copied === "ok" ? "Copied ✓" : copied === "fail" ? "Copy failed" : "Copy text"}
        </button>
        <button type="button" className="rounded bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-700" onClick={onExport} title="Export PDF (⌘P)">
          PDF
        </button>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <div className="mx-auto" style={{ width: widthPx * zoom, height: totalH * zoom }}>
          <div
            ref={pageRef}
            onClick={onPageClick}
            className="preview-interactive relative bg-white shadow-md"
            style={{ width: widthPx, minHeight: totalH, transform: `scale(${zoom})`, transformOrigin: "top left" }}
          >
            <ResumeTemplate resume={resume} style={style} />
            {m.breaks.map((y, i) => (
              <div key={i} className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-amber-500" style={{ top: y }}>
                <span className="absolute -top-5 right-1 bg-white px-1 text-[11px] text-amber-600">page {i + 2} starts here</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <PrintCopy resume={resume} style={style} />
    </div>
  );
}

/** The copy that actually gets printed: same template, no zoom, no overlays. */
function PrintCopy({ resume, style }: { resume: ResolvedResume; style: StyleSettings }) {
  const size = style.pageSize === "A4" ? "A4" : "letter";
  return createPortal(
    <div id="print-root">
      {/* Margin 0 keeps the browser's own header/footer off the page; the template supplies margins. */}
      <style>{`@page { size: ${size}; margin: 0; }`}</style>
      <ResumeTemplate resume={resume} style={style} />
    </div>,
    document.body,
  );
}

/** Copy via a hidden textarea and execCommand, for browsers that block the async clipboard API. */
function legacyCopy(text: string): boolean {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}
