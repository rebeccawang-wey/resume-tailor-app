import { useStore } from "../../store/useStore";
import type { Library, Version } from "../../types";
import { EditTab } from "./EditTab";
import { FilterBar } from "./FilterBar";
import { JobTab } from "./JobTab";
import { LibraryTab } from "./LibraryTab";

const TABS = [
  { id: "edit", label: "Edit" },
  { id: "job", label: "Job posting" },
  { id: "library", label: "Library" },
] as const;

export function EditorPanel({ library, version }: { library: Library; version: Version }) {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  return (
    <div className="flex h-full flex-col">
      <div className="flex gap-1 border-b border-neutral-300 bg-white px-3 pt-1.5">
        {TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${
              tab === t.id ? "border-neutral-900 font-medium" : "border-transparent text-neutral-400"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-auto px-3 py-3" data-editor-scroll>
        {tab === "edit" ? (
          <>
            <VersionDetails version={version} />
            {version.status === "submitted" ? (
              <p className="mb-3 rounded border border-green-300 bg-green-50 px-3 py-2 text-xs text-green-900">
                This version was submitted and is frozen. Duplicate it to make changes.
              </p>
            ) : null}
            <FilterBar library={library} />
            <EditTab library={library} version={version} />
          </>
        ) : tab === "job" ? (
          <JobTab library={library} version={version} />
        ) : (
          <>
            <FilterBar library={library} />
            <LibraryTab library={library} />
          </>
        )}
      </div>
    </div>
  );
}

/** Name / company / role of the open version. Commits on blur or Enter. */
function VersionDetails({ version }: { version: Version }) {
  const changeVersion = useStore((s) => s.changeVersion);
  const readOnly = version.status === "submitted";
  const field = (key: "name" | "company" | "role", label: string, cls: string) => (
    <label className={cls}>
      <span className="text-[11px] text-neutral-500">{label}</span>
      <input
        key={`${version.id}-${key}-${version[key] ?? ""}`}
        defaultValue={version[key] ?? ""}
        disabled={readOnly}
        className="w-full rounded border border-neutral-300 bg-white px-2 py-1 text-sm disabled:bg-neutral-100"
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={(e) => {
          const val = e.target.value.trim();
          if (key === "name" && !val) {
            e.target.value = version.name;
            return;
          }
          if (val === (version[key] ?? "")) return;
          changeVersion((v) => {
            if (key === "name") v.name = val;
            else if (val) v[key] = val;
            else delete v[key];
          });
        }}
      />
    </label>
  );
  return (
    <div className="mb-3 grid grid-cols-[2fr_1.3fr_1.3fr] gap-2">
      {field("name", "Version name", "block")}
      {field("company", "Company", "block")}
      {field("role", "Role", "block")}
    </div>
  );
}
