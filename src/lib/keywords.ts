// Job-posting keyword extraction and coverage. No AI: tokens, stop words, frequency.
import type { ResolvedResume } from "../types";
import { stripMarkup } from "./format";

export type Keyword = {
  /** Display form, e.g. "market risk". */
  term: string;
  count: number;
  /** True when the term matches a tag in the library. */
  isTag: boolean;
};

// Common English words plus job-posting filler that never makes a useful keyword.
const STOP = new Set(
  `a about above across after again against all also am an and any are as at be because been before being below between both but by
  can could did do does doing down during each either else etc even ever every few for from further get gets getting give given go
  had has have having he her here hers herself him himself his how however i if in into is it its itself just like make makes may
  me might more most must my myself no nor not now of off on once only or other our ours ourselves out over own per please same
  shall she should so some such than that the their theirs them themselves then there these they this those through to too under
  until up upon us use used using very via was we well were what when where whether which while who whom whose why will with within
  without would yet you your yours yourself yourselves
  ability able across additional apply applicant applicants applying around based best candidate candidates career careers
  company currently day days demonstrated desire desired environment equal etc excellent experience experiences familiarity
  following including ideal ideally identify job join key knowledge least level looking new opportunity opportunities
  part plus position positions preferred proven related relevant required requirement requirements responsibilities
  responsibility responsible role roles seeking skill skills strong successful support team teams time understanding
  various want week weeks work working year years`.split(/\s+/),
);

/** Lowercase tokens; keeps things like "c++", "s&p", "power-bi", "3.5", "vba". */
export function tokenize(text: string): string[] {
  return (stripMarkup(text).toLowerCase().match(/[a-z0-9][a-z0-9+#&.'’-]*/g) ?? [])
    .map((t) => t.replace(/['’]s$/, "").replace(/[.'’-]+$/, ""))
    .filter(Boolean);
}

/** Very light plural stemming so "risks"/"risk" and "strategies"/"strategy" count as one word. */
export function stem(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) return w.slice(0, -1);
  return w;
}

const isWordy = (t: string) => !STOP.has(t) && t.length >= 2 && !/^[\d.,%-]+$/.test(t);

/** Split text into runs of tokens with no sentence or list punctuation between them. */
function clauses(text: string): string[][] {
  // Sentence punctuation only counts when followed by a space, so "3.5" and "node.js" survive.
  return stripMarkup(text)
    .split(/[.!?:](?=\s|$)|[;()\[\]{}|•·\n\r\t,/]+/)
    .map(tokenize)
    .filter((c) => c.length);
}

/**
 * Candidate keywords from a posting: non-stop words and two-word phrases, ranked by frequency,
 * plus every word or phrase that matches an existing library tag. Words and phrases are merged
 * by stem. Two-word phrases need to appear at least twice (once is usually noise) unless they
 * match a tag.
 */
export function extractKeywords(posting: string, tags: string[] = [], limit = 30): Keyword[] {
  const tagKeys = new Set(tags.map((t) => t.toLowerCase().split(/[-\s]+/).map(stem).join(" ")));
  type Acc = { forms: Map<string, number>; count: number; first: number };
  const acc = new Map<string, Acc>();
  let pos = 0;
  const add = (words: string[]) => {
    const key = words.map(stem).join(" ");
    const surface = words.join(" ");
    const a = acc.get(key) ?? { forms: new Map(), count: 0, first: pos };
    a.count++;
    a.forms.set(surface, (a.forms.get(surface) ?? 0) + 1);
    acc.set(key, a);
  };

  for (const c of clauses(posting)) {
    for (let i = 0; i < c.length; i++, pos++) {
      if (isWordy(c[i])) add([c[i]]);
      if (i + 1 < c.length && isWordy(c[i]) && isWordy(c[i + 1])) add([c[i], c[i + 1]]);
    }
  }

  const all = [...acc].map(([key, a]) => {
    const term = [...a.forms].sort((x, y) => y[1] - x[1] || x[0].length - y[0].length)[0][0];
    return { key, term, count: a.count, first: a.first, isTag: tagKeys.has(key), phrase: key.includes(" ") };
  });
  const kept = all.filter((k) => k.isTag || !k.phrase || k.count >= 2);
  kept.sort((a, b) => Number(b.isTag) - Number(a.isTag) || b.count - a.count || a.first - b.first);

  const tagged = kept.filter((k) => k.isTag);
  const rest = kept.filter((k) => !k.isTag).slice(0, Math.max(0, limit - tagged.length));
  return [...tagged, ...rest]
    .sort((a, b) => b.count - a.count || Number(b.isTag) - Number(a.isTag) || a.first - b.first)
    .map(({ term, count, isTag }) => ({ term, count, isTag }));
}

/** All the text a reader sees in the selected bullets, profile and skills. */
export function resumeText(r: ResolvedResume): string {
  return r.sections
    .map((s) =>
      s.kind === "entries"
        ? s.entries.flatMap((e) => e.bullets.map((b) => b.text)).join("\n")
        : s.kind === "paragraph"
          ? s.text
          : s.groups.map((g) => g.items.join(", ")).join("\n"),
    )
    .join("\n");
}

/** Does the text contain the term (as whole words, stem- and hyphen-insensitive)? */
export function makeCoverageCheck(text: string) {
  const words = (t: string) => tokenize(t.replace(/-/g, " ")).map(stem);
  const joined = ` ${words(text).join(" ")} `;
  return (term: string) => {
    const t = words(term);
    return t.length > 0 && joined.includes(` ${t.join(" ")} `);
  };
}

/** The keyword list for a version: auto keywords minus removed, plus manually added. */
export function versionKeywords(
  posting: string,
  tags: string[],
  edits: { added: string[]; removed: string[] } | undefined,
): Keyword[] {
  const removed = new Set((edits?.removed ?? []).map((t) => t.toLowerCase()));
  const auto = extractKeywords(posting, tags).filter((k) => !removed.has(k.term.toLowerCase()));
  const have = new Set(auto.map((k) => k.term.toLowerCase()));
  const manual = (edits?.added ?? []).filter((t) => !have.has(t.toLowerCase())).map((term) => ({ term, count: 0, isTag: false }));
  return [...manual, ...auto];
}
