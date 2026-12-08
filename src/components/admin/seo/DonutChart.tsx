"use client";

import { formatInt, formatShare } from "@/lib/seo/format";

const COLORS = [
  "var(--seo-clicks)",
  "var(--seo-impressions)",
  "var(--seo-position)",
  "var(--seo-navy)",
  "var(--seo-violet)",
];

export function DonutChart({
  rows,
}: {
  rows: { label: string; value: number }[];
}) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (!total) return <p className="seo-empty">No device impressions in this range.</p>;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const segments = rows.reduce<
    { label: string; length: number; offset: number; color: string }[]
  >((list, row, index) => {
    const used = list.reduce((sum, item) => sum + item.length, 0);
    const length = (row.value / total) * circumference;
    return [
      ...list,
      {
        label: row.label,
        length,
        offset: used,
        color: COLORS[index % COLORS.length],
      },
    ];
  }, []);

  return (
    <div className="seo-donut">
      <svg viewBox="0 0 160 160" role="img" aria-label="Impressions by device">
        <circle cx="80" cy="80" r={radius} className="seo-donut-track" />
        {segments.map((segment) => (
          <circle
            key={segment.label}
            cx="80"
            cy="80"
            r={radius}
            fill="none"
            stroke={segment.color}
            strokeWidth="18"
            strokeDasharray={`${segment.length} ${circumference - segment.length}`}
            strokeDashoffset={-segment.offset}
            transform="rotate(-90 80 80)"
          />
        ))}
        <text x="80" y="76" textAnchor="middle" className="seo-donut-total">
          {formatInt(total)}
        </text>
        <text x="80" y="94" textAnchor="middle" className="seo-donut-caption">
          impressions
        </text>
      </svg>
      <ul className="seo-legend">
        {rows.map((row, index) => (
          <li key={row.label}>
            <span
              className="seo-swatch"
              style={{ background: COLORS[index % COLORS.length] }}
            />
            <span>{row.label}</span>
            <strong>{formatShare((row.value / total) * 100)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
