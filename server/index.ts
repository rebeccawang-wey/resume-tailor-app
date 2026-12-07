import express, { type NextFunction, type Request, type Response } from "express";
import { promises as fs } from "node:fs";
import path from "node:path";
import { LibrarySchema, VersionSchema } from "../src/types";
import { DATA_DIR, DataError, VERSIONS_DIR, readJson, versionPath, writeJson } from "./storage";

const PORT = Number(process.env.API_PORT ?? 5174);
const LIBRARY_FILE = path.join(DATA_DIR, "library.json");

const app = express();
app.use(express.json({ limit: "5mb" }));

app.get("/api/library", async (_req, res) => {
  res.json(await readJson(LIBRARY_FILE, LibrarySchema));
});

app.put("/api/library", async (req, res) => {
  res.json(await writeJson(LIBRARY_FILE, LibrarySchema, req.body));
});

/** All versions, newest first. A broken file is reported instead of failing the whole list. */
app.get("/api/versions", async (_req, res) => {
  await fs.mkdir(VERSIONS_DIR, { recursive: true });
  const files = (await fs.readdir(VERSIONS_DIR)).filter((f) => f.endsWith(".json"));
  const versions = [];
  const errors: string[] = [];
  for (const f of files) {
    try {
      versions.push(await readJson(path.join(VERSIONS_DIR, f), VersionSchema));
    } catch (e: any) {
      errors.push(e.message);
    }
  }
  versions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ versions, errors });
});

app.get("/api/versions/:id", async (req, res) => {
  res.json(await readJson(versionPath(req.params.id), VersionSchema));
});

app.put("/api/versions/:id", async (req, res) => {
  if (req.body?.id !== req.params.id) throw new DataError("Version id in body does not match URL", 400);
  res.json(await writeJson(versionPath(req.params.id), VersionSchema, req.body));
});

app.delete("/api/versions/:id", async (req, res) => {
  try {
    await fs.unlink(versionPath(req.params.id));
  } catch (e: any) {
    if (e.code === "ENOENT") throw new DataError("Version not found", 404);
    throw e;
  }
  res.status(204).end();
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof DataError ? err.status : 500;
  if (status >= 500) console.error(err.message);
  res.status(status).json({ error: err.message });
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`API on http://localhost:${PORT}  (data: ${DATA_DIR})`);
});
