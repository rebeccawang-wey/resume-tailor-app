const MONTHS = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.", "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec."];

/** "2025-12" -> "Dec. 2025"; "present" -> "Present". */
export function formatYearMonth(ym: string): string {
  if (ym === "present") return "Present";
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${month} ${m[1]}` : m[1];
}

/** Date text for an entry: dateLabel wins, else "start - end", else whichever exists. */
export function formatDates(e: { start?: string; end?: string; dateLabel?: string }): string | undefined {
  if (e.dateLabel) return e.dateLabel;
  if (e.start && e.end) return e.start === e.end ? formatYearMonth(e.start) : `${formatYearMonth(e.start)} - ${formatYearMonth(e.end)}`;
  if (e.start) return formatYearMonth(e.start);
  if (e.end) return formatYearMonth(e.end);
  return undefined;
}

export type TextRun = { text: string; bold: boolean };

/** Parse the only supported markup, **bold**. Unmatched ** is left as literal text. */
export function parseBold(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index), bold: false });
    runs.push({ text: m[1], bold: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), bold: false });
  return runs;
}

/** Strip **bold** markers, for plain-text uses (character counts, text export). */
export function stripMarkup(text: string): string {
  return parseBold(text)
    .map((r) => r.text)
    .join("");
}
