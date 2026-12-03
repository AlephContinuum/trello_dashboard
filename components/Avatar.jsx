/** A person's name for the screen: their name, else their email. */
export const displayName = (p) => p.name || p.email || "Someone";

/** A person's Google photo, or their initial when there is none. Sizes: small (cards), normal, large (admin page). */
export default function Avatar({ person, small, large }) {
  const size = small ? "h-5 w-5 text-[10px]" : large ? "h-10 w-10 text-sm" : "h-7 w-7 text-xs";
  const label = displayName(person);
  return person.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={person.image} alt={label} title={label} referrerPolicy="no-referrer" className={`${size} shrink-0 rounded-full ring-2 ring-white`} />
  ) : (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`${size} inline-flex shrink-0 items-center justify-center rounded-full bg-orange-100 font-semibold text-orange-800 ring-2 ring-white`}
    >
      {label[0].toUpperCase()}
    </span>
  );
}
