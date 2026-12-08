export function StatusPill({
  tone,
  children,
}: {
  tone: "good" | "warn" | "bad" | "info" | "neutral";
  children: string;
}) {
  return <span className={`seo-pill seo-pill--${tone}`}>{children}</span>;
}
