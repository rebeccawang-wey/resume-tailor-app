import { useMemo, useState } from "react";
import { buildDefaultVersion } from "../lib/defaultVersion";
import { resolve } from "../lib/resolve";
import { duplicateVersion, markSubmitted, slugId } from "../lib/versionOps";
import { saveNow, useCurrentVersion, useStore } from "../store/useStore";
import type { Version } from "../types";
import { Button, Modal, useDismiss } from "./ui";

export function TopBar() {
  const current = useCurrentVersion();
  const [dialog, setDialog] = useState<"new" | "duplicate" | "submit" | null>(null);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);

  return (
    <header className="flex items-center gap-2 border-b border-neutral-300 bg-white px-3 py-2 text-sm">
      <span className="mr-1 font-semibold">Resume Tailor</span>
      <VersionPicker />
      <Button onClick={() => setDialog("new")}>+ New</Button>
      <Button onClick={() => setDialog("duplicate")} disabled={!current}>
        Duplicate
      </Button>
      <Button
        onClick={() => setDialog("submit")}
        disabled={!current || current.status === "submitted"}
        title={current?.status === "submitted" ? `Submitted ${new Date(current.submittedAt ?? "").toLocaleDateString()}` : "Freeze this version as sent"}
      >
        {current?.status === "submitted" ? "Submitted ✓" : "Mark submitted"}
      </Button>
      <Button variant={view === "log" ? "primary" : "default"} onClick={() => setView(view === "log" ? "editor" : "log")}>
        Applications
      </Button>
      <div className="ml-2 flex gap-0.5">
        <Button variant="ghost" onClick={undo} disabled={!canUndo} title="Undo (⌘Z)">
          ↶
        </Button>
        <Button variant="ghost" onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z)">
          ↷
        </Button>
      </div>
      <SaveIndicator />
      {dialog === "new" || dialog === "duplicate" ? <VersionDialog mode={dialog} source={current} onClose={() => setDialog(null)} /> : null}
      {dialog === "submit" && current ? <SubmitDialog version={current} onClose={() => setDialog(null)} /> : null}
    </header>
  );
}

function SaveIndicator() {
  const state = useStore((s) => s.saveState);
  const error = useStore((s) => s.saveError);
  const text = { saved: "Saved", dirty: "Unsaved…", saving: "Saving…", error: "Save failed" }[state];
  const color = { saved: "text-neutral-500", dirty: "text-neutral-500", saving: "text-neutral-500", error: "text-red-600" }[state];
  return (
    <button type="button" className={`ml-auto text-xs ${color}`} title={error ?? "Saves automatically. ⌘S saves now."} onClick={() => saveNow()}>
      {state === "saved" ? "✓ " : ""}
      {text}
      {state === "error" ? " (click to retry)" : ""}
    </button>
  );
}

const describe = (v: Version) => [v.company, v.role].filter(Boolean).join(" · ");

function VersionPicker() {
  const versions = useStore((s) => s.doc.versions);
  const currentId = useStore((s) => s.doc.currentId);
  const setCurrent = useStore((s) => s.setCurrent);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useDismiss(open, () => setOpen(false));

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return Object.values(versions)
      .filter((v) => !needle || `${v.name} ${v.company ?? ""} ${v.role ?? ""}`.toLowerCase().includes(needle))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [versions, q]);
  const current = currentId ? versions[currentId] : undefined;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="flex max-w-[22rem] items-center gap-2 rounded border border-neutral-300 bg-white px-2 py-1 hover:bg-neutral-50"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="truncate">{current?.name ?? "No version"}</span>
        {current ? <StatusBadge v={current} /> : null}
        <span className="text-neutral-400">▾</span>
      </button>
      {open ? (
        <div className="absolute left-0 top-9 z-40 w-[26rem] rounded-md border border-neutral-200 bg-white p-1.5 shadow-lg">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, company, role…"
            className="mb-1 w-full rounded border border-neutral-300 px-2 py-1 text-sm"
            onKeyDown={(e) => {
              if (e.key === "Enter" && list[0]) {
                setCurrent(list[0].id);
                setOpen(false);
              }
            }}
          />
          <div className="max-h-80 overflow-auto">
            {list.map((v) => (
              <button
                type="button"
                key={v.id}
                className={`block w-full rounded px-2 py-1.5 text-left hover:bg-neutral-100 ${v.id === currentId ? "bg-neutral-100" : ""}`}
                onClick={() => {
                  setCurrent(v.id);
                  setOpen(false);
                }}
              >
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium">{v.name}</span>
                  <StatusBadge v={v} />
                </div>
                <div className="truncate text-xs text-neutral-500">{describe(v) || "—"}</div>
              </button>
            ))}
            {!list.length ? <p className="px-2 py-2 text-xs text-neutral-500">No matches.</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function StatusBadge({ v }: { v: Version }) {
  return v.status === "submitted" ? (
    <span className="rounded bg-green-100 px-1.5 text-[10px] font-medium uppercase text-green-800">submitted</span>
  ) : (
    <span className="rounded bg-neutral-100 px-1.5 text-[10px] font-medium uppercase text-neutral-500">draft</span>
  );
}

const DEFAULT_BASE = "__default__";

function VersionDialog({ mode, source, onClose }: { mode: "new" | "duplicate"; source?: Version; onClose: () => void }) {
  const versions = useStore((s) => s.doc.versions);
  const change = useStore((s) => s.change);
  const [name, setName] = useState(mode === "duplicate" && source ? `${source.name} (copy)` : "");
  const [company, setCompany] = useState(mode === "duplicate" ? (source?.company ?? "") : "");
  const [role, setRole] = useState(mode === "duplicate" ? (source?.role ?? "") : "");
  const [base, setBase] = useState(source?.id ?? DEFAULT_BASE);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const now = new Date().toISOString();
    const id = slugId(name);
    const init = { id, name: name.trim(), company: company.trim() || undefined, role: role.trim() || undefined, now };
    change((d) => {
      const from = mode === "duplicate" ? source : base === DEFAULT_BASE ? undefined : d.versions[base];
      const v = from ? duplicateVersion(from as Version, init) : { ...buildDefaultVersion(d.library, init), company: init.company, role: init.role };
      if (!from) for (const k of ["company", "role"] as const) if (v[k] === undefined) delete v[k];
      d.versions[id] = v;
      d.currentId = id;
    });
    onClose();
  };

  const field = "w-full rounded border border-neutral-300 px-2 py-1 text-sm";
  return (
    <Modal title={mode === "new" ? "New version" : `Duplicate “${source?.name}”`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <label className="block">
          <span className="text-xs text-neutral-600">Name</span>
          <input autoFocus className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Example Corp – Data Analyst Intern" />
        </label>
        <div className="flex gap-2">
          <label className="block flex-1">
            <span className="text-xs text-neutral-600">Company</span>
            <input className={field} value={company} onChange={(e) => setCompany(e.target.value)} />
          </label>
          <label className="block flex-1">
            <span className="text-xs text-neutral-600">Role</span>
            <input className={field} value={role} onChange={(e) => setRole(e.target.value)} />
          </label>
        </div>
        {mode === "new" ? (
          <label className="block">
            <span className="text-xs text-neutral-600">Start from</span>
            <select className={field} value={base} onChange={(e) => setBase(e.target.value)}>
              <option value={DEFAULT_BASE}>Everything, first wording of each point</option>
              {Object.values(versions).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={!name.trim()}>
            {mode === "new" ? "Create" : "Duplicate"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Freeze a version: store what it renders now, so later library edits never change what was sent. */
function SubmitDialog({ version, onClose }: { version: Version; onClose: () => void }) {
  const change = useStore((s) => s.change);
  const library = useStore((s) => s.doc.library);
  const submit = () => {
    const snapshot = structuredClone(resolve(library, version));
    const now = new Date().toISOString();
    change((d) => markSubmitted(d.versions[version.id], snapshot, now));
    onClose();
  };
  return (
    <Modal title={`Mark “${version.name}” as submitted?`} onClose={onClose}>
      <div className="space-y-3 text-sm text-neutral-600">
        <p>
          The resume is saved exactly as it looks now{version.company ? ` for ${version.company}` : ""}. Later edits to your library won’t change it,
          and it can’t be edited. Duplicate it to make a new version from it.
        </p>
        <p className="text-xs">You can undo this with ⌘Z.</p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} autoFocus>
            Mark submitted
          </Button>
        </div>
      </div>
    </Modal>
  );
}
