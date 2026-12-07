import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LibrarySchema } from "../types";
import { buildDefaultVersion } from "./defaultVersion";
import { extractKeywords, makeCoverageCheck, resumeText, stem, tokenize, versionKeywords } from "./keywords";
import { allTags } from "./libraryOps";
import { resolve } from "./resolve";

const POSTING = `Market Risk Analyst – Summer 2027

We are seeking a summer analyst to join our Market Risk team. You will build Value-at-Risk models,
backtest risk models, and report market risk exposures to senior stakeholders.

Requirements:
- Strong Python and SQL skills; experience with VaR and expected shortfall.
- Knowledge of financial markets and derivatives.
- Excellent communication skills and the ability to explain risk models to non-technical audiences.
- Experience with Bloomberg is a plus. Python experience preferred.`;

describe("tokenize and stem", () => {
  it("keeps technical tokens and drops trailing punctuation", () => {
    expect(tokenize("Python, SQL; C++ and node.js. Bank's S&P 500.")).toEqual(["python", "sql", "c++", "and", "node.js", "bank", "s&p", "500"]);
  });
  it("merges simple plurals", () => {
    expect(stem("risks")).toBe("risk");
    expect(stem("strategies")).toBe("strategy");
    expect(stem("analysis")).toBe("analysis");
    expect(stem("business")).toBe("business");
  });
});

describe("extractKeywords", () => {
  const kw = extractKeywords(POSTING, ["risk", "python", "sql", "leadership", "market-risk"]);
  const terms = kw.map((k) => k.term);

  it("ranks frequent words and phrases first and drops stop words", () => {
    expect(terms[0]).toBe("risk");
    expect(terms).toContain("market risk");
    expect(terms).toContain("python");
    expect(terms).toContain("bloomberg");
    for (const stop of ["the", "and", "experience", "skills", "strong", "ability", "team"]) expect(terms).not.toContain(stop);
  });

  it("merges plurals and counts them together", () => {
    const models = kw.find((k) => k.term === "models");
    expect(models?.count).toBe(3);
    expect(terms).not.toContain("model");
  });

  it("keeps two-word phrases only when repeated or tagged", () => {
    expect(terms).toContain("risk models"); // appears 3 times
    expect(terms).not.toContain("senior stakeholders"); // once
    expect(kw.find((k) => k.term === "market risk")?.isTag).toBe(true);
  });

  it("flags words that match library tags", () => {
    expect(kw.find((k) => k.term === "python")).toMatchObject({ isTag: true, count: 2 });
    expect(kw.find((k) => k.term === "bloomberg")?.isTag).toBe(false);
    expect(terms).not.toContain("leadership"); // tag, but not in the posting
  });

  it("respects the limit but always keeps tag matches", () => {
    const few = extractKeywords(POSTING, ["bloomberg"], 3);
    expect(few.length).toBeLessThanOrEqual(3);
    expect(few.map((k) => k.term)).toContain("bloomberg");
  });

  it("returns nothing for an empty posting", () => {
    expect(extractKeywords("   ")).toEqual([]);
  });
});

describe("coverage", () => {
  const lib = LibrarySchema.parse(JSON.parse(readFileSync("src/lib/__fixtures__/library.json", "utf8")));
  const r = resolve(lib, buildDefaultVersion(lib, { id: "v", name: "V", now: "2026-01-01T00:00:00Z" }));
  const covered = makeCoverageCheck(resumeText(r));

  it("matches whole words and phrases, plural-insensitive", () => {
    expect(covered("python")).toBe(true);
    expect(covered("Bloomberg")).toBe(true); // in skills
    expect(covered("backtest")).toBe(true); // "backtests" in a bullet
    expect(covered("expected shortfall")).toBe(true); // bullet says "expected-shortfall"
    expect(covered("dashboard")).toBe(false); // only in a heading, not a bullet
    expect(covered("derivatives")).toBe(false);
    expect(covered("ewm")).toBe(false); // no partial-word matches
  });

  it("tags from the library feed keyword extraction", () => {
    const kw = extractKeywords(POSTING, allTags(lib).map((t) => t.tag));
    expect(kw.find((k) => k.term === "risk")?.isTag).toBe(true);
  });
});

describe("versionKeywords", () => {
  it("applies removed and added chips", () => {
    const kw = versionKeywords(POSTING, [], { added: ["CFA", "python"], removed: ["bloomberg"] });
    const terms = kw.map((k) => k.term);
    expect(terms[0]).toBe("CFA");
    expect(terms.filter((t) => t.toLowerCase() === "python")).toHaveLength(1);
    expect(terms).not.toContain("bloomberg");
  });
});
