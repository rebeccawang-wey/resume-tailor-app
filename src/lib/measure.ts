import type { StyleSettings } from "../types";
import { PAGE_SIZES_IN } from "../components/preview/ResumeTemplate";
import { parseBold } from "./format";

/** Bullet text indent in the template (see .r-bullets > li padding-left). */
export const BULLET_INDENT_IN = 0.22;

let ctx: CanvasRenderingContext2D | null = null;
function measurer() {
  if (!ctx) ctx = document.createElement("canvas").getContext("2d");
  return ctx!;
}

/**
 * Estimate how many lines a bullet will take in the rendered resume, by greedy word-wrapping
 * with the real font metrics. Also returns how many words sit on the last line (for spotting
 * bullets that wrap by only a word or two).
 */
export function estimateLines(text: string, style: StyleSettings, opts: { indentIn?: number } = {}) {
  const widthPx = (PAGE_SIZES_IN[style.pageSize].w - 2 * style.marginIn - (opts.indentIn ?? BULLET_INDENT_IN)) * 96;
  const sizePx = (style.fontSizePt * 96) / 72;
  const c = measurer();
  const font = (bold: boolean) => `${bold ? 700 : 400} ${sizePx}px "${style.fontFamily}", Carlito, sans-serif`;

  // Words with their widths (a word may straddle bold runs, so measure piecewise).
  const words: { w: number; space: number }[] = [];
  let pending = 0;
  let pendingHas = false;
  c.font = font(false);
  const spaceW = c.measureText(" ").width;
  for (const run of parseBold(text)) {
    c.font = font(run.bold);
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        if (pendingHas) words.push({ w: pending, space: spaceW });
        pending = 0;
        pendingHas = false;
      } else {
        pending += c.measureText(part).width;
        pendingHas = true;
      }
    }
  }
  if (pendingHas) words.push({ w: pending, space: spaceW });
  if (!words.length) return { lines: 0, lastLineWords: 0 };

  let lines = 1;
  let x = 0;
  let lastLineWords = 0;
  for (const word of words) {
    const need = x === 0 ? word.w : x + word.space + word.w;
    if (need > widthPx + 0.5 && x > 0) {
      lines++;
      x = word.w;
      lastLineWords = 1;
    } else {
      x = need;
      lastLineWords++;
    }
  }
  return { lines, lastLineWords };
}
