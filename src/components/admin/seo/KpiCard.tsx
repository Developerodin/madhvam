"use client";

import { Sparkline } from "@/components/admin/seo/LineAreaChart";

export function KpiCard({
  label,
  value,
  hint,
  tone,
  series,
}: {
  label: string;
  value: string;
  hint: string;
  tone: "clicks" | "impressions" | "ctr" | "position";
  series: (number | null)[];
}) {
  const color = `var(--seo-${tone})`;
  return (
    <article className={`seo-kpi seo-kpi--${tone}`}>
      <p className="seo-kpi-label">{label}</p>
      <p className="seo-kpi-value">{value}</p>
      <p className="seo-kpi-hint">{hint}</p>
      <Sparkline values={series} color={color} />
    </article>
  );
}
