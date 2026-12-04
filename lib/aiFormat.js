// Turns an AI reply into blocks the UI can lay out: section headings, bullet items and paragraphs,
// with **bold** card titles and [TAG, TAG] chips. Pure (no React), so it is unit-tested.
// The prompts in lib/ai.js ask for exactly this shape; anything else still renders as plain lines.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "due 2026-12-05" -> "due Dec 5" (fixed month names, so server and browser agree). */
const shortDates = (s) => s.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, y, m, d) => `${MONTHS.at(Number(m) - 1) ?? m} ${Number(d)}`);

/** The colour family of one tag. */
export function tagTone(tag) {
  const t = tag.toUpperCase();
  if (/OVERDUE|URGENT|LATE|BLOCKED/.test(t)) return "danger";
  if (/DUE SOON|HIGH|TODAY/.test(t)) return "warning";
  if (/BEHIND PLAN/.test(t)) return "plan";
  if (/^(DONE|FINISHED|COMPLETE)/.test(t)) return "done";
  if (/^LOW$/.test(t)) return "info";
  return "quiet";
}

/** What kind of section a label starts, for its icon and colour. */
export function sectionTone(label) {
  const l = label.toLowerCase();
  if (/^(overall|summary|progress\b)/.test(l)) return "summary";
  if (/^(in progress|doing|working on)/.test(l)) return "progress";
  if (/^(done|completed|finished)/.test(l)) return "done";
  if (/^(risk|overdue|blocked|attention|watch|due soon)/.test(l)) return "risk";
  if (/^(next|today|plan|focus|up next|priorit)/.test(l)) return "next";
  if (/^team\b/.test(l)) return "team";
  return "group";
}

/** Splits a line into text, **bold** and [tag, tag] pieces. */
export function parseInline(line) {
  const out = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]{1,80})\]/g;
  let last = 0;
  let m;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push({ t: "text", v: shortDates(line.slice(last, m.index)) });
    if (m[1] !== undefined) out.push({ t: "bold", v: m[1] });
    else
      for (const tag of m[2].split(",").map((s) => s.trim()).filter(Boolean)) {
        out.push({ t: "tag", v: shortDates(tag), tone: tagTone(tag) });
      }
    last = re.lastIndex;
  }
  if (last < line.length) out.push({ t: "text", v: shortDates(line.slice(last)) });
  // Stray single asterisks from markdown the model was asked not to use
  return out.map((p) => (p.t === "text" ? { ...p, v: p.v.replace(/\*+/g, "") } : p)).filter((p) => p.v !== "");
}

const HEADING = /^#{1,6}\s+(.+?):?\s*$/;
const BULLET = /^(?:[-•*]|\d{1,2}[.)])\s+(.*)$/;
// "Risks:" or "Risks: none": a colon followed by a space or the end of the line (so 10:30 is not a label)
const LABEL = /^\*{0,2}([^\s:*][^:*]{0,60}?)\*{0,2}:(?:\s+(.*))?$/;

/** Blocks: { kind: "heading", label, tone, rest } | { kind: "item", inline } | { kind: "text", inline }. */
export function parseAiText(text = "") {
  const blocks = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let m;
    if ((m = line.match(HEADING))) {
      blocks.push({ kind: "heading", label: m[1].replace(/\*/g, ""), tone: sectionTone(m[1]), rest: [] });
    } else if ((m = line.match(BULLET))) {
      blocks.push({ kind: "item", inline: parseInline(m[1]) });
    } else if ((m = line.match(LABEL)) && m[1].trim().split(/\s+/).length <= (m[2] ? 3 : 6)) {
      // A label alone on its line may be a board or person name (up to 6 words); with text after it,
      // only a short label ("Risks: none") counts, so a sentence like "Do X first: it is late" stays a sentence
      const label = m[1].trim();
      blocks.push({ kind: "heading", label, tone: sectionTone(label), rest: parseInline(m[2] ?? "") });
    } else {
      blocks.push({ kind: "text", inline: parseInline(line) });
    }
  }
  return blocks;
}
