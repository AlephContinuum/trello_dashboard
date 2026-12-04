"use client";
// Shared "Playground" UI kit: palette, icons, dialog, toasts, animated numbers, progress ring, confetti, skeletons.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";

/* ---------- Palette ---------- */

export const PALETTE = ["#7c5cff", "#ff7a45", "#10a99b", "#f2b100", "#ff5c9d", "#3b8cff"];
/** Text-safe partner shade for each palette colour (4.5:1 on its own tint) */
export const PALETTE_INK = ["#4b2ed1", "#b8400f", "#0b6e65", "#8a5a00", "#b3155c", "#1d5fc2"];

/** A stable palette index from any id, so a board keeps its colour everywhere. */
export const colorIndex = (id = "") => [...String(id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % PALETTE.length;

export const SPRING = { type: "spring", stiffness: 420, damping: 30, mass: 0.8 };
export const SOFT = { type: "spring", stiffness: 260, damping: 26 };

/* ---------- Icons (inline, 1.75 stroke) ---------- */

const paths = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  team: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 19v-1a4 4 0 0 0-3-3.87M15.5 3.13a3.5 3.5 0 0 1 0 6.75",
  plus: "M12 5v14M5 12h14",
  search: "m21 21-4.35-4.35M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15",
  sparkle: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  check: "M5 12.5 10 17.5 19 7",
  close: "M6 6l12 12M18 6 6 18",
  trash: "M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3",
  share: "M16 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6M8 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M16 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6M10.6 13.5l2.8 1.6M13.4 6.9l-2.8 1.6",
  logout: "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3",
  menu: "M4 7h16M4 12h16M4 17h16",
  board: "M4 4h5v16H4zM10.5 4h5v10h-5zM17 4h3v13h-3z",
  arrow: "M5 12h14M13 6l6 6-6 6",
  calendar: "M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  leave: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  mail: "M4 6h16v12H4zM4 7l8 6 8-6",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
};

export function Icon({ name, size = 18, className = "", strokeWidth = 1.75 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={paths[name]} />
    </svg>
  );
}

/** The app mark: three bouncy columns. */
export function Logo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="10" fill="#17131f" />
      <rect x="6" y="7" width="5.5" height="16" rx="2.75" fill="#7c5cff" />
      <rect x="13.25" y="7" width="5.5" height="10" rx="2.75" fill="#ff7a45" />
      <rect x="20.5" y="7" width="5.5" height="19" rx="2.75" fill="#10a99b" />
    </svg>
  );
}

/* ---------- Dialog ---------- */

/** Dimmed overlay with a springy dialog. Click outside or Esc closes it. */
export function Modal({ onClose, labelledBy, children, wide = false, accent }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !e.defaultPrevented && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    // overflow-y-auto: on a short screen the dialog scrolls, so its buttons stay reachable
    <motion.div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#17131f]/40 p-4 sm:pt-16"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.97 }}
        transition={SPRING}
        className={`relative w-full overflow-hidden rounded-[26px] bg-paper shadow-[var(--shadow-pop)] ${wide ? "max-w-2xl" : "max-w-lg"}`}
      >
        {accent && <div className="h-2 w-full" style={{ background: accent }} aria-hidden="true" />}
        <div className="p-6">{children}</div>
      </motion.div>
    </motion.div>
  );
}

export const CloseButton = ({ onClick, label = "Close" }) => (
  <button type="button" onClick={onClick} aria-label={label} className="icon_btn">
    <Icon name="close" />
  </button>
);

/* ---------- Toasts ---------- */

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

const TOAST_TONE = {
  success: "bg-ink text-white",
  celebrate: "bg-accent text-white",
  error: "bg-danger-ink text-white",
  info: "bg-paper text-ink border border-line",
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const next = useRef(0);
  const push = useCallback((text, tone = "success") => {
    const id = ++next.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3" role="status" aria-live="polite">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: -16, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              transition={SPRING}
              className={`pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold shadow-[var(--shadow-lift)] ${TOAST_TONE[t.tone]}`}
            >
              <Icon name={t.tone === "error" ? "close" : t.tone === "celebrate" ? "sparkle" : "check"} size={16} />
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

/* ---------- Numbers and progress ---------- */

/** A number that counts up to its value. */
export function AnimatedNumber({ value, className = "" }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const rounded = useTransform(mv, (v) => Math.round(v).toLocaleString());
  useEffect(() => {
    if (reduce) return mv.set(value);
    const controls = animate(mv, value, { duration: 0.9, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [value, reduce, mv]);
  return <motion.span className={`tabular-nums ${className}`}>{rounded}</motion.span>;
}

/** A ring that fills to `value` (0 to 1), with the percentage in the middle. */
export function ProgressRing({ value, size = 56, stroke = 6, color = "#12b76a", label }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.round(value * 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label ?? `${pct}% done`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(23 19 31 / 0.08)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value) }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-extrabold tabular-nums" aria-hidden="true">
        {pct}%
      </span>
    </div>
  );
}

/* ---------- Celebration ---------- */

const ConfettiContext = createContext(() => {});
/** fire(x, y): a burst of confetti at a point on screen. */
export const useConfetti = () => useContext(ConfettiContext);

export function ConfettiProvider({ children }) {
  const [bursts, setBursts] = useState([]);
  const [mounted, setMounted] = useState(false); // the portal exists only in the browser; waiting keeps hydration in step
  useEffect(() => setMounted(true), []);
  const reduce = useReducedMotion();
  const n = useRef(0);
  const fire = useCallback(
    (x, y) => {
      if (reduce) return;
      const id = ++n.current;
      const pieces = Array.from({ length: 22 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 22 + (i % 3) * 0.2;
        const dist = 60 + ((i * 37) % 70);
        return { i, dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist - 40, color: PALETTE[i % PALETTE.length], rot: (i * 47) % 360, round: i % 3 === 0 };
      });
      setBursts((b) => [...b, { id, x, y, pieces }]);
      setTimeout(() => setBursts((b) => b.filter((p) => p.id !== id)), 1100);
    },
    [reduce]
  );

  return (
    <ConfettiContext.Provider value={fire}>
      {children}
      {mounted &&
        createPortal(
          <div className="pointer-events-none fixed inset-0 z-[70]" aria-hidden="true">
            {bursts.map((b) =>
              b.pieces.map((p) => (
                <motion.span
                  key={`${b.id}-${p.i}`}
                  className="absolute block"
                  style={{ left: b.x, top: b.y, width: p.round ? 8 : 7, height: p.round ? 8 : 12, background: p.color, borderRadius: p.round ? 999 : 2 }}
                  initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.6 }}
                  animate={{ x: p.dx, y: [0, p.dy, p.dy + 90], opacity: [1, 1, 0], rotate: p.rot + 220, scale: 1 }}
                  transition={{ duration: 1, ease: "easeOut" }}
                />
              ))
            )}
          </div>,
          document.body
        )}
    </ConfettiContext.Provider>
  );
}

/* ---------- Placeholders ---------- */

export const Skeleton = ({ className = "" }) => <div className={`skeleton ${className}`} aria-hidden="true" />;

/** A friendly empty state with a little bouncing doodle. */
export function EmptyState({ title, text, children, color = "#7c5cff" }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-[22px] border-2 border-dashed border-line-strong px-6 py-10 text-center">
      <motion.svg width="74" height="58" viewBox="0 0 74 58" aria-hidden="true" animate={{ y: [0, -6, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}>
        <rect x="2" y="10" width="18" height="40" rx="7" fill={color} opacity="0.9" />
        <rect x="28" y="2" width="18" height="30" rx="7" fill="#ff7a45" opacity="0.9" />
        <rect x="54" y="16" width="18" height="38" rx="7" fill="#10a99b" opacity="0.9" />
      </motion.svg>
      <p className="text-lg font-bold">{title}</p>
      {text && <p className="max-w-sm text-sm text-ink-mute">{text}</p>}
      {children}
    </div>
  );
}

/** Centered message with one action, for sign-in and not-found states. */
export function Notice({ text, children }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <EmptyState title={text}>{children}</EmptyState>
    </div>
  );
}

/** Relative time like "3h ago", "yesterday", "Dec 1". */
export function timeAgo(iso) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 172800) return "yesterday";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Unique ids for labelled controls. */
export const useUid = () => useId().replace(/:/g, "");
