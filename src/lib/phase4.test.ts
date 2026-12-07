import { readFileSync } from "node:fs";
import { produce } from "immer";
import { describe, expect, it } from "vitest";
import { LibrarySchema, VersionSchema, type Library } from "../types";
import { buildDefaultVersion } from "./defaultVersion";
import { markSubmitted, setVariantText } from "./versionOps";
import { toPlainText } from "./plainText";
import { resolve } from "./resolve";

const T = "2026-01-01T00:00:00.000Z";
const lib: Library = LibrarySchema.parse(JSON.parse(readFileSync("src/lib/__fixtures__/library.json", "utf8")));
const draft = buildDefaultVersion(lib, { id: "v", name: "V", now: T });

describe("markSubmitted", () => {
  it("freezes the rendered resume so later library edits don't change it", () => {
    const sent = produce(draft, (d) => markSubmitted(d, resolve(lib, draft), "2026-02-01T00:00:00.000Z"));
    expect(VersionSchema.parse(sent)).toMatchObject({ status: "submitted", submittedAt: "2026-02-01T00:00:00.000Z" });
    const firstVariant = lib.sections[2].entries[0].points[0].variants[0];
    const edited = produce(lib, (d) => {
      setVariantText(d, firstVariant.id, "CHANGED AFTER SENDING", T);
      d.header.name = "Someone Else";
    });
    expect(JSON.stringify(resolve(edited, sent))).not.toContain("CHANGED AFTER SENDING");
    expect(resolve(edited, sent).header.name).toBe("Alex Morgan");
    expect(JSON.stringify(resolve(edited, draft))).toContain("CHANGED AFTER SENDING");
  });
});

describe("toPlainText", () => {
  const text = toPlainText(resolve(lib, draft));
  const lines = text.split("\n");

  it("starts with name and contacts, then uppercase section titles", () => {
    expect(lines[0]).toBe("Alex Morgan");
    expect(lines[1]).toBe("Chicago, IL | (555) 010-0199 | alex.morgan@example.com");
    expect(lines).toContain("PROFILE");
    expect(lines).toContain("EXPERIENCE & LEADERSHIP");
  });

  it("formats each entry layout and strips **bold** markers", () => {
    expect(lines).toContain("Lakeshore University | Chicago, IL");
    expect(lines).toContain("B.Sc. Statistics and Economics | Expected May 2028");
    expect(lines).toContain("• GPA: 3.8/4.0; Dean's List, 2025 and 2026.");
    expect(lines).toContain("Portfolio Risk Dashboard | Ongoing");
    expect(lines).toContain("Personal project | Python, SQL, DuckDB");
    expect(lines).toContain("Teaching Assistant, Introductory Statistics, Lakeshore University | Sep. 2025 - Present");
    expect(lines).toContain("Tools: Tableau, Power BI, Bloomberg, Git, DuckDB");
    expect(text).not.toContain("**");
  });
});
