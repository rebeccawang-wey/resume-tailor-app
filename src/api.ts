import { LibrarySchema, VersionSchema, formatZodError, type Library, type Version } from "./types";

async function request(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store", ...init });
  if (res.status === 204) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `${url} failed (${res.status})`);
  return body;
}

const put = (url: string, data: unknown) =>
  request(url, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

export async function fetchLibrary(): Promise<Library> {
  const parsed = LibrarySchema.safeParse(await request("/api/library"));
  if (!parsed.success) throw new Error(formatZodError("library.json", parsed.error));
  return parsed.data;
}

export async function fetchVersions(): Promise<{ versions: Version[]; errors: string[] }> {
  const body = (await request("/api/versions")) as { versions: unknown[]; errors: string[] };
  return { versions: body.versions.map((v) => VersionSchema.parse(v)), errors: body.errors };
}

export const putLibrary = (lib: Library) => put("/api/library", lib);
export const putVersion = (v: Version) => put(`/api/versions/${encodeURIComponent(v.id)}`, v);
export const deleteVersion = (id: string) => request(`/api/versions/${encodeURIComponent(id)}`, { method: "DELETE" });
