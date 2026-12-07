import { produce } from "immer";
import { create } from "zustand";
import { deleteVersion, fetchLibrary, fetchVersions, putLibrary, putVersion } from "../api";
import { EMPTY_FILTER, type Filter } from "../lib/libraryOps";
import type { Library, Version } from "../types";

/** Everything that is saved to disk, plus which version was open (so undo returns you there). */
export type Doc = { library: Library; versions: Record<string, Version>; currentId: string | null };

export type SaveState = "saved" | "dirty" | "saving" | "error";
const HISTORY_LIMIT = 200;
const LAST_VERSION_KEY = "resume-tailor:currentVersion";

type State = {
  status: "loading" | "ready" | "error";
  loadError?: string;
  fileErrors: string[];
  doc: Doc;
  saved: Pick<Doc, "library" | "versions">; // what is on disk (by reference)
  saveState: SaveState;
  saveError?: string;
  past: Doc[];
  future: Doc[];
  /** Variant whose text editor should open (after "+ variant" / "+ point"). */
  editingVariantId: string | null;
  /** UI only (not saved, not undoable). */
  tab: Tab;
  view: "editor" | "log";
  filter: Filter;
  /** Set by clicking the preview; the editor opens, scrolls to and highlights the target. */
  jump: { pointId?: string; entryId?: string; nonce: number } | null;

  load: () => Promise<void>;
  setCurrent: (id: string) => void;
  /** Apply an undoable change to the library and/or versions. */
  change: (recipe: (d: Doc) => void) => void;
  /** Apply an undoable change to the open version (no-op if it is submitted). */
  changeVersion: (recipe: (v: Version, lib: Library) => void) => void;
  undo: () => void;
  redo: () => void;
  save: () => Promise<void>;
  setEditing: (variantId: string | null) => void;
  setTab: (tab: Tab) => void;
  setView: (view: "editor" | "log") => void;
  setFilter: (f: Partial<Filter>) => void;
  jumpTo: (target: { pointId?: string; entryId?: string }) => void;
  clearJump: () => void;
};

export type Tab = "edit" | "job" | "library";

const empty: Doc = { library: { header: { name: "", contacts: [] }, sections: [], skills: [] }, versions: {}, currentId: null };

export function isDirty(s: Pick<State, "doc" | "saved">) {
  const { doc, saved } = s;
  if (doc.library !== saved.library) return true;
  const a = Object.keys(doc.versions);
  const b = Object.keys(saved.versions);
  return a.length !== b.length || a.some((id) => doc.versions[id] !== saved.versions[id]);
}

function remember(id: string | null) {
  try {
    if (id) localStorage.setItem(LAST_VERSION_KEY, id);
  } catch {
    /* storage unavailable: not important */
  }
}

export const useStore = create<State>()((set, get) => ({
  status: "loading",
  fileErrors: [],
  doc: empty,
  saved: { library: empty.library, versions: {} },
  saveState: "saved",
  past: [],
  future: [],
  editingVariantId: null,
  tab: "edit",
  view: "editor",
  filter: EMPTY_FILTER,
  jump: null,

  async load() {
    try {
      const [library, { versions, errors }] = await Promise.all([fetchLibrary(), fetchVersions()]);
      const map = Object.fromEntries(versions.map((v) => [v.id, v]));
      let last: string | null = null;
      try {
        last = localStorage.getItem(LAST_VERSION_KEY);
      } catch {
        /* ignore */
      }
      const currentId = last && map[last] ? last : (versions[0]?.id ?? null);
      set({
        status: "ready",
        loadError: undefined,
        fileErrors: errors,
        doc: { library, versions: map, currentId },
        saved: { library, versions: map },
        saveState: "saved",
        past: [],
        future: [],
      });
    } catch (e) {
      set({ status: "error", loadError: (e as Error).message });
    }
  },

  setCurrent(id) {
    remember(id);
    set((s) => ({ doc: { ...s.doc, currentId: id }, editingVariantId: null, view: "editor" }));
  },

  change(recipe) {
    const prev = get().doc;
    const next = produce(prev, recipe);
    if (next === prev) return;
    remember(next.currentId);
    set((s) => ({ doc: next, past: [...s.past, prev].slice(-HISTORY_LIMIT), future: [] }));
  },

  changeVersion(recipe) {
    const { doc } = get();
    const v = doc.currentId ? doc.versions[doc.currentId] : undefined;
    if (!v || v.status === "submitted") return;
    get().change((d) => {
      const draft = d.versions[v.id];
      recipe(draft, d.library as Library);
      draft.updatedAt = new Date().toISOString();
    });
  },

  undo() {
    const { past, doc, future } = get();
    const prev = past.at(-1);
    if (!prev) return;
    remember(prev.currentId);
    set({ doc: prev, past: past.slice(0, -1), future: [doc, ...future], editingVariantId: null });
  },

  redo() {
    const { past, doc, future } = get();
    const next = future[0];
    if (!next) return;
    remember(next.currentId);
    set({ doc: next, past: [...past, doc], future: future.slice(1), editingVariantId: null });
  },

  async save() {
    const s = get();
    if (s.saveState === "saving" || !isDirty(s)) return;
    const { library, versions } = s.doc; // save exactly this snapshot
    set({ saveState: "saving", saveError: undefined });
    try {
      if (library !== s.saved.library) await putLibrary(library);
      for (const [id, v] of Object.entries(versions)) if (v !== s.saved.versions[id]) await putVersion(v);
      for (const id of Object.keys(s.saved.versions)) if (!versions[id]) await deleteVersion(id);
      set({ saved: { library, versions } });
      const after = get();
      set({ saveState: isDirty(after) ? "dirty" : "saved" });
      if (isDirty(after)) scheduleSave(); // changes arrived while saving
    } catch (e) {
      set({ saveState: "error", saveError: (e as Error).message });
    }
  },

  setEditing(variantId) {
    set({ editingVariantId: variantId });
  },

  setTab(tab) {
    set({ tab });
  },

  setView(view) {
    set({ view });
  },

  setFilter(f) {
    set((s) => ({ filter: { ...s.filter, ...f } }));
  },

  clearJump() {
    set({ jump: null });
  },

  jumpTo(target) {
    set((s) => ({ tab: "edit", jump: { ...target, nonce: (s.jump?.nonce ?? 0) + 1 } }));
  },
}));

// ---------- autosave: 500 ms after the last change ----------

let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleSave() {
  clearTimeout(timer);
  timer = setTimeout(() => useStore.getState().save(), 500);
}

useStore.subscribe((s, prev) => {
  if (s.status !== "ready" || (s.doc === prev.doc && s.saved === prev.saved)) return;
  if (s.doc.library === prev.doc.library && s.doc.versions === prev.doc.versions) return; // only currentId moved
  if (isDirty(s)) {
    if (s.saveState !== "saving") useStore.setState({ saveState: "dirty" });
    scheduleSave();
  }
});

/** Save right now (Cmd/Ctrl+S). */
export function saveNow() {
  clearTimeout(timer);
  return useStore.getState().save();
}

// ---------- selectors ----------

export const useCurrentVersion = () => useStore((s) => (s.doc.currentId ? s.doc.versions[s.doc.currentId] : undefined));
export const useLibrary = () => useStore((s) => s.doc.library);
