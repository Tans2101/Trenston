const SIZE = { sm: "h-9 w-9 text-sm", md: "h-12 w-12 text-base", lg: "h-20 w-20 text-3xl" };

/** Initials only. We don't collect faces. */
export default function Avatar({ name = "", size = "md" }) {
  const letters = name.replace(/[^\p{L}\s]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase();
  return <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full bg-navy font-semibold tracking-tight text-white ${SIZE[size]}`}>{letters || "T"}</span>;
}
