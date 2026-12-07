import { Fragment, type CSSProperties } from "react";
import { parseBold } from "../../lib/format";
import type { ResolvedEntry, ResolvedResume, ResolvedSection, StyleSettings } from "../../types";
import "./resume.css";

/** Page dimensions in inches, shared with the preview's page-break measurement. */
export const PAGE_SIZES_IN = { Letter: { w: 8.5, h: 11 }, A4: { w: 8.27, h: 11.69 } } as const;
/** The top padding is the margin minus this (matches the original resume). Keep in sync with resume.css. */
export const TOP_TRIM_IN = 0.15;

/** Usable content height per page, in CSS px (96/in). */
export function pageMetrics(style: StyleSettings) {
  const page = PAGE_SIZES_IN[style.pageSize];
  const topPad = Math.max(0, style.marginIn - TOP_TRIM_IN) * 96;
  const bottomPad = style.marginIn * 96;
  return { widthPx: page.w * 96, heightPx: page.h * 96, topPad, bottomPad, usable: page.h * 96 - topPad - bottomPad };
}

function Rich({ text }: { text: string }) {
  return (
    <>
      {parseBold(text).map((r, i) => (r.bold ? <b key={i}>{r.text}</b> : <Fragment key={i}>{r.text}</Fragment>))}
    </>
  );
}

function Row({ left, right }: { left: React.ReactNode; right?: string }) {
  return (
    <div className="r-row">
      <div>{left}</div>
      {right ? <div className="r-right">{right}</div> : null}
    </div>
  );
}

function EntryHead({ e }: { e: ResolvedEntry }) {
  switch (e.layout) {
    case "education":
      return (
        <>
          <Row left={<span className="r-bold">{e.org}</span>} right={e.location} />
          <Row left={[e.title, e.subtitle].filter(Boolean).join(" | ")} right={e.dates} />
        </>
      );
    case "project": {
      const line2 = [e.title, e.subtitle].filter(Boolean).join(" | ");
      return (
        <>
          <Row left={<span className="r-bold">{e.org}</span>} right={e.dates} />
          {line2 ? <div className="r-italic">{line2}</div> : null}
        </>
      );
    }
    case "role":
      return (
        <>
          <Row
            left={
              <>
                <span className="r-bold">{e.title}</span>
                {e.org ? <> | {e.org}</> : null}
                {e.location ? <>, {e.location}</> : null}
              </>
            }
            right={e.dates}
          />
          {e.subtitle ? <div className="r-italic">{e.subtitle}</div> : null}
        </>
      );
  }
}

function SectionBody({ s }: { s: ResolvedSection }) {
  switch (s.kind) {
    case "paragraph":
      return (
        <p className="r-paragraph">
          {s.sentences?.length ? (
            s.sentences.map((x, i) => (
              <Fragment key={i}>
                {i > 0 ? " " : null}
                <span data-point-id={x.pointId}>
                  <Rich text={x.text} />
                </span>
              </Fragment>
            ))
          ) : (
            <Rich text={s.text} />
          )}
        </p>
      );
    case "skills":
      return (
        <div className="r-skills">
          {s.groups.map((g, i) => (
            <p key={i}>
              <span className="r-bold">{g.label}:</span> {g.items.join(", ")}
            </p>
          ))}
        </div>
      );
    case "entries":
      return (
        <>
          {s.entries.map((e, i) => (
            <div className="r-entry" key={i}>
              <div data-entry-id={e.entryId}>
                <EntryHead e={e} />
              </div>
              {e.bullets.length ? (
                <ul className="r-bullets">
                  {e.bullets.map((b, j) => (
                    <li key={j} data-point-id={b.pointId} data-variant-id={b.variantId}>
                      <Rich text={b.text} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </>
      );
  }
}

/** Pure presentational template: ResolvedResume + StyleSettings -> plain, selectable HTML. */
export function ResumeTemplate({ resume, style }: { resume: ResolvedResume; style: StyleSettings }) {
  const page = PAGE_SIZES_IN[style.pageSize];
  const vars = {
    "--font": `"${style.fontFamily}", Carlito, Calibri, sans-serif`,
    "--size": `${style.fontSizePt}pt`,
    "--lh": String(style.lineHeight),
    "--margin": `${style.marginIn}in`,
    "--page-w": `${page.w}in`,
    "--page-h": `${page.h}in`,
  } as CSSProperties;

  return (
    <article className="resume" style={vars}>
      <header>
        <h1 className="r-name">{resume.header.name}</h1>
        <p className="r-contacts">
          {resume.header.contacts.map((c, i) => (
            <Fragment key={i}>
              {i > 0 ? <span className="r-sep">|</span> : null}
              {c.url ? <a href={c.url}>{c.value}</a> : c.value}
            </Fragment>
          ))}
        </p>
      </header>
      {resume.sections.map((s, i) => (
        <section className="r-section" key={i}>
          <h2 className="r-heading">{s.title}</h2>
          <SectionBody s={s} />
        </section>
      ))}
    </article>
  );
}
