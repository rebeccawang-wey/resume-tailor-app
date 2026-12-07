import { promises as fs } from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { formatZodError } from "../src/types";

export const DATA_DIR = process.env.RESUME_DATA_DIR ?? path.resolve(process.cwd(), "data");
export const VERSIONS_DIR = path.join(DATA_DIR, "versions");
const BACKUP_DIR = path.join(DATA_DIR, ".backups");
const MAX_BACKUPS = 20;

export class DataError extends Error {
  constructor(
    message: string,
    public status = 500,
  ) {
    super(message);
  }
}

/** Read and validate a JSON file. Throws DataError with a readable message on bad JSON or schema. */
export async function readJson<S extends z.ZodType>(file: string, schema: S): Promise<z.infer<S>> {
  const rel = path.relative(DATA_DIR, file);
  let raw: string;
  try {
    raw = await fs.readFile(file, "utf8");
  } catch (e: any) {
    if (e.code === "ENOENT") throw new DataError(`${rel} not found`, 404);
    throw e;
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (e: any) {
    throw new DataError(`${rel} is not valid JSON: ${e.message}`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new DataError(formatZodError(rel, parsed.error));
  return parsed.data;
}

/** Copy the current file into .backups/ with a timestamp, keeping the newest MAX_BACKUPS. */
async function backup(file: string) {
  try {
    await fs.access(file);
  } catch {
    return; // nothing to back up yet
  }
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const base = path.relative(DATA_DIR, file).replaceAll(path.sep, "__");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await fs.copyFile(file, path.join(BACKUP_DIR, `${base}.${stamp}`));

  const prefix = `${base}.`;
  const old = (await fs.readdir(BACKUP_DIR)).filter((f) => f.startsWith(prefix)).sort();
  await Promise.all(old.slice(0, Math.max(0, old.length - MAX_BACKUPS)).map((f) => fs.unlink(path.join(BACKUP_DIR, f))));
}

/** Validate, back up the old copy, then write to a temp file and rename (atomic on the same disk). */
export async function writeJson<S extends z.ZodType>(file: string, schema: S, data: unknown): Promise<z.infer<S>> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new DataError(formatZodError(path.relative(DATA_DIR, file), parsed.error), 400);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await backup(file);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(parsed.data, null, 2) + "\n", "utf8");
  await fs.rename(tmp, file);
  return parsed.data;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
export function versionPath(id: string): string {
  if (!SAFE_ID.test(id)) throw new DataError(`Invalid version id "${id}"`, 400);
  return path.join(VERSIONS_DIR, `${id}.json`);
}
