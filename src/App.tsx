import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApplicationLog } from "./components/ApplicationLog";
import { EditorPanel } from "./components/editor/EditorPanel";
import { PreviewPane } from "./components/preview/PreviewPane";
import { TopBar } from "./components/TopBar";
import { exportPdf, pdfFileName } from "./lib/exportPdf";
import { resolve } from "./lib/resolve";
import { isDirty, saveNow, useCurrentVersion, useLibrary, useStore } from "./store/useStore";

const SPLIT_KEY = "resume-tailor:split";

export default function App() {
  const status = useStore((s) => s.status);
  const loadError = useStore((s) => s.loadError);
  const fileErrors = useStore((s) => s.fileErrors);
  const library = useLibrary();
  const version = useCurrentVersion();
  const view = useStore((s) => s.view);
  const resume = useMemo(() => (version ? resolve(library, version) : null), [library, version]);

  useEffect(() => {
    useStore.getState().load();
  }, []);

  const doExport = useCallback(() => {
    if (version) exportPdf(pdfFileName(library.header.name, version));
  }, [library, version]);

  useShortcuts(doExport);
  useWarnOnUnsavedClose();

  if (status === "loading") return <p className="p-6 text-sm text-neutral-500">Loading…</p>;
  if (status === "error")
    return <pre className="m-4 whitespace-pre-wrap rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">{loadError}</pre>;

  return (
    <div className="flex h-screen flex-col text-neutral-900">
      <TopBar />
      {fileErrors.length ? (
        <pre className="mx-3 mt-2 whitespace-pre-wrap rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          Some version files could not be loaded and were skipped:{"\n"}
          {fileErrors.join("\n\n")}
        </pre>
      ) : null}
      {view === "log" ? (
        <ApplicationLog />
      ) : version && resume ? (
        <Split
          left={<EditorPanel library={library} version={version} />}
          right={<PreviewPane resume={resume} style={version.style} onExport={doExport} />}
        />
      ) : (
        <p className="p-6 text-sm text-neutral-500">No versions yet. Click “+ New” to create one.</p>
      )}
    </div>
  );
}

/** Resizable left/right split (left defaults to 45%). */
function Split({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  const [pct, setPct] = useState(() => {
    try {
      return Number(localStorage.getItem(SPLIT_KEY)) || 45;
    } catch {
      return 45;
    }
  });
  const box = useRef<HTMLDivElement>(null);
  const onDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => {
      const r = box.current!.getBoundingClientRect();
      setPct(Math.min(75, Math.max(25, ((ev.clientX - r.left) / r.width) * 100)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setPct((p) => {
        try {
          localStorage.setItem(SPLIT_KEY, String(Math.round(p)));
        } catch {
          /* ignore */
        }
        return p;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <main ref={box} className="flex min-h-0 flex-1">
      <section className="min-w-0 bg-neutral-50" style={{ width: `${pct}%` }}>
        {left}
      </section>
      <div className="w-1.5 shrink-0 cursor-col-resize bg-neutral-300 hover:bg-blue-400" onPointerDown={onDown} title="Drag to resize" />
      <section className="min-w-0 flex-1">{right}</section>
    </main>
  );
}

const isTextField = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);

/** ⌘/Ctrl+Z undo, ⇧⌘Z / Ctrl+Y redo, ⌘S save, ⌘P export. Text fields keep their own undo. */
function useShortcuts(onExport: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        saveNow();
      } else if (k === "p") {
        e.preventDefault();
        onExport();
      } else if ((k === "z" || k === "y") && !isTextField(e.target)) {
        e.preventDefault();
        const { undo, redo } = useStore.getState();
        if (k === "y" || e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExport]);
}

function useWarnOnUnsavedClose() {
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (isDirty(useStore.getState())) {
        saveNow();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, []);
}
