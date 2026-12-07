import type { Version } from "../types";

const clean = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** "Alex J. Morgan" + "Example Corp" -> "Alex_Morgan_Resume_Example_Corp". */
export function pdfFileName(fullName: string, version?: Version) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const who = parts.length > 1 ? `${parts[0]}_${parts[parts.length - 1]}` : (parts[0] ?? "Resume");
  const company = version?.company ? clean(version.company) : "";
  return clean(`${who}_Resume${company ? `_${company}` : ""}`);
}

/** Open the print dialog. The browser uses document.title as the default PDF file name. */
export function exportPdf(fileName: string) {
  const prev = document.title;
  document.title = fileName;
  const restore = () => {
    document.title = prev;
    window.removeEventListener("afterprint", restore);
  };
  window.addEventListener("afterprint", restore);
  window.print();
}
