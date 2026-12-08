"use client";

const COLORS = [
  "var(--seo-clicks)",
  "var(--seo-impressions)",
  "var(--seo-ctr)",
  "var(--seo-navy)",
  "var(--seo-terracotta)",
  "var(--seo-violet)",
  "var(--seo-position)",
];

export function BarList({
  rows,
  label,
}: {
  rows: { label: string; value: number; display: string }[];
  label: string;
}) {
  if (!rows.length) return null;
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <div className="seo-bars" aria-label={label}>
      {rows.map((row, index) => (
        <div className="seo-bar-row" key={`${row.label}-${index}`}>
          <span className="seo-bar-label" title={row.label}>
            {row.label}
          </span>
          <span className="seo-bar-track">
            <span
              className="seo-bar-fill"
              style={{
                width: `${Math.max(2, (row.value / max) * 100)}%`,
                background: COLORS[index % COLORS.length],
              }}
            />
          </span>
          <span className="seo-bar-value">{row.display}</span>
        </div>
      ))}
    </div>
  );
}
