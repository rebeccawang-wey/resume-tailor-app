import { useMemo, useState } from "react";
import { useStore } from "../store/useStore";
import type { Version } from "../types";
import { Button } from "./ui";

type StatusFilter = "all" | "draft" | "submitted";
type SortKey = "date" | "name" | "company";

/** Date used for sorting and display: when it was sent, else when it was last edited. */
const keyDate = (v: Version) => v.submittedAt ?? v.updatedAt;
const fmt = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—";

/** Every version with company, role, status and dates. */
export function ApplicationLog() {
  const versions = useStore((s) => s.doc.versions);
  const currentId = useStore((s) => s.doc.currentId);
  const setCurrent = useStore((s) => s.setCurrent);
  const setView = useStore((s) => s.setView);
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "date", desc: true });

  const rows = useMemo(() => {
    const list = Object.values(versions).filter((v) => status === "all" || v.status === status);
    const val = (v: Version) => (sort.key === "date" ? keyDate(v) : sort.key === "name" ? v.name : (v.company ?? "")).toLowerCase();
    list.sort((a, b) => val(a).localeCompare(val(b)) * (sort.desc ? -1 : 1));
    return list;
  }, [versions, status, sort]);

  const counts = useMemo(() => {
    const all = Object.values(versions);
    return { all: all.length, draft: all.filter((v) => v.status === "draft").length, submitted: all.filter((v) => v.status === "submitted").length };
  }, [versions]);

  const header = (key: SortKey, label: string) => (
    <th className="px-3 py-2 text-left font-medium">
      <button
        type="button"
        className="hover:underline"
        onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key === "date" }))}
      >
        {label}
        {sort.key === key ? (sort.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );

  return (
    <div className="flex-1 overflow-auto bg-neutral-50 p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-4 flex items-center gap-3">
          <h1 className="text-lg font-semibold">Application log</h1>
          <div className="ml-4 flex rounded border border-neutral-300 bg-white text-sm">
            {(["all", "draft", "submitted"] as const).map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => setStatus(s)}
                className={`px-3 py-1 capitalize ${status === s ? "bg-neutral-900 text-white" : "hover:bg-neutral-100"}`}
              >
                {s} ({counts[s]})
              </button>
            ))}
          </div>
          <Button className="ml-auto" onClick={() => setView("editor")}>
            Back to editor
          </Button>
        </div>
        <table className="w-full overflow-hidden rounded-md border border-neutral-200 bg-white text-sm">
          <thead className="bg-neutral-100 text-neutral-600">
            <tr>
              {header("name", "Version")}
              {header("company", "Company")}
              <th className="px-3 py-2 text-left font-medium">Role</th>
              <th className="px-3 py-2 text-left font-medium">Status</th>
              {header("date", "Submitted / last edited")}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id} className={`border-t border-neutral-100 ${v.id === currentId ? "bg-blue-50/50" : ""}`}>
                <td className="px-3 py-2 font-medium">{v.name}</td>
                <td className="px-3 py-2">{v.company ?? "—"}</td>
                <td className="px-3 py-2">{v.role ?? "—"}</td>
                <td className="px-3 py-2">
                  {v.status === "submitted" ? (
                    <span className="rounded bg-green-100 px-1.5 py-0.5 text-xs font-medium text-green-800">Submitted</span>
                  ) : (
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-600">Draft</span>
                  )}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {v.submittedAt ? fmt(v.submittedAt) : <span className="text-neutral-500">edited {fmt(v.updatedAt)}</span>}
                </td>
                <td className="px-3 py-2 text-right">
                  <button type="button" className="text-blue-700 hover:underline" onClick={() => setCurrent(v.id)}>
                    Open
                  </button>
                </td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-neutral-500">
                  No {status === "all" ? "" : status} versions.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
