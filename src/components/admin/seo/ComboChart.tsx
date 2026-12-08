"use client";

import { useState } from "react";
import { formatInt } from "@/lib/seo/format";
import type { DatePoint } from "@/lib/seo/types";

const width = 640;
const height = 220;
const pad = { left: 48, right: 52, top: 16, bottom: 28 };

export function ComboChart({ points }: { points: DatePoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  if (points.length < 2) return null;
  const clicks = points.map((point) => point.clicks);
  const impressions = points.map((point) => point.impressions);
  const maxClicks = Math.max(...clicks, 1);
  const maxImpressions = Math.max(...impressions, 1);
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const baseline = height - pad.bottom;
  const slot = innerWidth / points.length;
  const barWidth = Math.max(1.5, slot * 0.62);
  const xAt = (index: number) => pad.left + slot * index + slot / 2;

  const line = points
    .map((point, index) => {
      const x = xAt(index);
      const y = pad.top + (1 - point.impressions / maxImpressions) * innerHeight;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const activePoint = active != null ? points[active] : null;

  return (
    <figure className="seo-chart seo-chart--wide">
      <figcaption className="seo-chart-caption">
        <span className="seo-swatch" style={{ background: "var(--seo-clicks)" }} />
        Clicks
        <span className="seo-swatch" style={{ background: "var(--seo-impressions)" }} />
        Impressions
        <span className="seo-chart-hint">Bars are clicks, the line is impressions</span>
      </figcaption>
      <div className="seo-chart-frame">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Daily clicks and impressions"
          onMouseLeave={() => setActive(null)}
          onMouseMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = (event.clientX - rect.left) / rect.width;
            const index = Math.floor(
              ((ratio * width - pad.left) / innerWidth) * points.length,
            );
            setActive(Math.min(Math.max(index, 0), points.length - 1));
          }}
        >
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={baseline}
            y2={baseline}
            className="seo-chart-axis"
          />
          <text x={pad.left - 8} y={pad.top + 4} className="seo-chart-tick" textAnchor="end">
            {formatInt(maxClicks)}
          </text>
          <text
            x={width - pad.right + 8}
            y={pad.top + 4}
            className="seo-chart-tick"
          >
            {formatInt(maxImpressions)}
          </text>
          {points.map((point, index) => {
            const barHeight = (point.clicks / maxClicks) * innerHeight;
            return (
              <rect
                key={point.date}
                x={xAt(index) - barWidth / 2}
                y={baseline - barHeight}
                width={barWidth}
                height={barHeight}
                fill="var(--seo-clicks)"
                opacity={active == null || active === index ? 0.9 : 0.35}
                rx={1}
              />
            );
          })}
          <path d={line} fill="none" stroke="var(--seo-impressions)" strokeWidth={2.2} />
          <text x={pad.left} y={height - 8} className="seo-chart-tick">
            {points[0].date.slice(5)}
          </text>
          <text x={width - pad.right} y={height - 8} className="seo-chart-tick" textAnchor="end">
            {points[points.length - 1].date.slice(5)}
          </text>
        </svg>
        {activePoint ? (
          <p className="seo-chart-tip">
            <strong>{activePoint.date}</strong>
            <span>{formatInt(activePoint.clicks)} clicks</span>
            <span>{formatInt(activePoint.impressions)} impressions</span>
          </p>
        ) : null}
      </div>
    </figure>
  );
}
