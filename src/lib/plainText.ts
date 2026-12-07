import type { ResolvedResume } from "../types";
import { stripMarkup } from "./format";

/** The resume as plain text, for job portals that ask you to paste it. */
export function toPlainText(r: ResolvedResume): string {
  const out: string[] = [r.header.name, r.header.contacts.map((c) => c.value).join(" | ")];
  for (const s of r.sections) {
    out.push("", s.title.toUpperCase());
    if (s.kind === "paragraph") out.push(stripMarkup(s.text));
    else if (s.kind === "skills") for (const g of s.groups) out.push(`${g.label}: ${g.items.join(", ")}`);
    else
      s.entries.forEach((e, i) => {
        if (i > 0) out.push("");
        const join = (...xs: (string | undefined)[]) => xs.filter(Boolean).join(" | ");
        if (e.layout === "role") {
          out.push(join([e.title, e.org].filter(Boolean).join(", "), e.location, e.dates));
          if (e.subtitle) out.push(e.subtitle);
        } else if (e.layout === "education") {
          out.push(join(e.org, e.location));
          out.push(join(e.title, e.subtitle, e.dates));
        } else {
          out.push(join(e.org, e.dates));
          const line2 = join(e.title, e.subtitle);
          if (line2) out.push(line2);
        }
        for (const b of e.bullets) out.push(`• ${stripMarkup(b.text)}`);
      });
  }
  return out.join("\n") + "\n";
}
