"use client";
import { motion } from "motion/react";

import { parseAiText } from "@lib/aiFormat";
import { Icon, SOFT } from "@components/ui";

// Section look by kind: icon, accent colour and a soft tint
const SECTION = {
  summary: { icon: "sparkle", color: "#6d4aff", tint: "#f4f0ff" },
  progress: { icon: "bolt", color: "#ff7a45", tint: "#fff3ec" },
  done: { icon: "check", color: "#12b76a", tint: "#ecfdf3" },
  risk: { icon: "flag", color: "#e5484d", tint: "#fff1f1" },
  next: { icon: "arrow", color: "#3b8cff", tint: "#eef5ff" },
  team: { icon: "team", color: "#10a99b", tint: "#e9faf7" },
  group: { icon: "board", color: "#4a4456", tint: "#f6f3ee" },
};
const TAG = {
  danger: "bg-danger-soft text-danger-ink",
  warning: "bg-warn-soft text-warn-ink",
  plan: "bg-plan-soft text-plan-ink",
  done: "bg-done-soft text-done-ink",
  info: "bg-[#eef5ff] text-[#1d5fc2]",
  quiet: "bg-[#17131f]/[0.06] text-ink-soft",
};

/** One line of AI text: plain words, **bold** card titles and tag chips. */
function Inline({ parts }) {
  return parts.map((p, i) =>
    p.t === "bold" ? (
      <strong key={i} className="font-semibold text-ink">
        {p.v}
      </strong>
    ) : p.t === "tag" ? (
      <span key={i} className={`chip mx-0.5 align-[1px] ${TAG[p.tone]}`}>
        {p.v}
      </span>
    ) : (
      <span key={i}>{p.v}</span>
    )
  );
}

const isNone = (parts) => parts.length === 1 && parts[0].t === "text" && /^(none|nothing( urgent)?)\.?$/i.test(parts[0].v.trim());

/** Groups blocks into sections: a heading and the lines under it (lines before any heading form a loose section). */
function sectionsOf(blocks) {
  const sections = [];
  for (const b of blocks) {
    if (b.kind === "heading") sections.push({ ...b, lines: [] });
    else {
      if (!sections.length) sections.push({ kind: "loose", lines: [] });
      sections.at(-1).lines.push(b);
    }
  }
  return sections;
}

/**
 * An AI reply laid out for reading: tinted sections with an icon, bullet rows, bold card names and tag chips.
 * `compact` is for chat bubbles: same structure, no cards around sections.
 */
export default function AiText({ text, compact = false }) {
  const sections = sectionsOf(parseAiText(text));

  if (compact)
    return (
      <div className="space-y-2.5">
        {sections.map((s, i) => {
          const look = SECTION[s.tone] ?? SECTION.group;
          return (
            <div key={i}>
              {s.kind === "heading" && (
                <p className="flex items-center gap-1.5 font-bold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-white" style={{ background: look.color }}>
                    <Icon name={look.icon} size={12} strokeWidth={2.25} />
                  </span>
                  {s.label}
                  {s.rest.length > 0 && (
                    <span className="font-normal text-ink-soft">
                      <Inline parts={s.rest} />
                    </span>
                  )}
                </p>
              )}
              <Lines lines={s.lines} color={s.kind === "heading" ? look.color : "#9a93a3"} compact />
            </div>
          );
        })}
      </div>
    );

  const many = sections.filter((s) => s.kind === "heading" && s.tone !== "summary").length >= 3;
  return (
    <div className={`grid grid-cols-1 gap-2.5 ${many ? "sm:grid-cols-2" : ""}`}>
      {sections.map((s, i) => {
        const look = SECTION[s.tone] ?? SECTION.group;
        const wide = s.kind !== "heading" || s.tone === "summary" || s.tone === "team" || !many;
        return (
          <motion.section
            key={i}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SOFT, delay: Math.min(i, 8) * 0.06 }}
            className={`rounded-2xl p-3 text-sm ${wide ? "sm:col-span-2" : ""}`}
            style={{ background: s.kind === "heading" ? look.tint : "transparent" }}
          >
            {s.kind === "heading" && (
              <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: look.color }}>
                  <Icon name={look.icon} size={14} strokeWidth={2.25} />
                </span>
                <span className="font-extrabold tracking-tight text-ink">{s.label}</span>
                {s.rest.length > 0 &&
                  (isNone(s.rest) ? (
                    <span className="text-ink-mute italic">none</span>
                  ) : (
                    <span className="leading-relaxed text-ink-soft">
                      <Inline parts={s.rest} />
                    </span>
                  ))}
              </h3>
            )}
            <Lines lines={s.lines} color={look.color} />
          </motion.section>
        );
      })}
    </div>
  );
}

function Lines({ lines, color, compact = false }) {
  if (!lines.length) return null;
  return (
    <ul className={`${compact ? "mt-1 space-y-1" : "mt-2 space-y-1.5"} leading-relaxed text-ink-soft`}>
      {lines.map((l, i) =>
        l.kind === "item" ? (
          isNone(l.inline) ? (
            <li key={i} className="pl-4 text-ink-mute italic">
              none
            </li>
          ) : (
            <li key={i} className="flex gap-2">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
              <span className="min-w-0">
                <Inline parts={l.inline} />
              </span>
            </li>
          )
        ) : (
          <li key={i} className="list-none">
            <Inline parts={l.inline} />
          </li>
        )
      )}
    </ul>
  );
}
