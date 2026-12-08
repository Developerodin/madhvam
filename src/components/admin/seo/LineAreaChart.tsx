"use client";

import { useState } from "react";

type Point = { date: string; value: number | null };

const width = 640;
const height = 200;
const pad = { left: 48, right: 16, top: 16, bottom: 28 };

const shortDate = (value: string) => (value.length >= 10 ? value.slice(5) : value);

export function LineAreaChart({
  points,
  label,
  format,
  color,
  invert = false,
}: {
  points: Point[];
  label: string;
  format: (value: number) => string;
  color: string;
  invert?: boolean;
}) {
  const [active, setActive] = useState<number | null>(null);
  const numeric = points
    .map((point) => point.value)
    .filter((value): value is number => value != null);
  if (!points.length || !numeric.length) {
    return <p className="seo-empty">No {label.toLowerCase()} points in this range.</p>;
  }

  const min = Math.min(...numeric);
  const max = Math.max(...numeric);
  const span = max - min || 1;
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const baseline = height - pad.bottom;
  const yFor = (value: number) => {
    const ratio = (value - min) / span;
    return pad.top + (invert ? ratio : 1 - ratio) * innerHeight;
  };
  const coords = points.map((point, index) => {
    if (point.value == null) return null;
    const x = pad.left + (index / Math.max(points.length - 1, 1)) * innerWidth;
    return { x, y: yFor(point.value) };
  });

  const segments: { x: number; y: number }[][] = [];
  let current: { x: number; y: number }[] = [];
  for (const point of coords) {
    if (!point) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      current.push(point);
    }
  }
  if (current.length) segments.push(current);

  const line = segments
    .map((segment) =>
      segment
        .map(
          (point, index) =>
            `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`,
        )
        .join(" "),
    )
    .join(" ");
  const area = segments
    .map((segment) => {
      const first = segment[0];
      const last = segment[segment.length - 1];
      const edge = segment
        .map(
          (point, index) =>
            `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`,
        )
        .join(" ");
      return `${edge} L${last.x.toFixed(1)},${baseline} L${first.x.toFixed(1)},${baseline} Z`;
    })
    .join(" ");

  const showDots = points.length <= 40;
  const activePoint = active != null ? coords[active] : null;
  const activeValue = active != null ? points[active] : null;

  return (
    <figure className="seo-chart">
      <figcaption className="seo-chart-caption">
        <span className="seo-swatch" style={{ background: color }} />
        {label}
        {invert ? <span className="seo-chart-hint">Higher on the chart is a better rank</span> : null}
      </figcaption>
      <div className="seo-chart-frame">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${label} by day`}
          onMouseLeave={() => setActive(null)}
          onMouseMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = (event.clientX - rect.left) / rect.width;
            const index = Math.round(ratio * Math.max(points.length - 1, 0));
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
            {format(invert ? min : max)}
          </text>
          <text x={pad.left - 8} y={baseline} className="seo-chart-tick" textAnchor="end">
            {format(invert ? max : min)}
          </text>
          <path d={area} fill={color} opacity={0.16} />
          <path d={line} fill="none" stroke={color} strokeWidth={2.2} />
          {showDots
            ? coords.map((point, index) =>
                point ? (
                  <circle key={points[index].date} cx={point.x} cy={point.y} r={2.4} fill={color} />
                ) : null,
              )
            : null}
          {activePoint ? (
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1={pad.top}
              y2={baseline}
              className="seo-chart-guide"
            />
          ) : null}
          <text x={pad.left} y={height - 8} className="seo-chart-tick">
            {shortDate(points[0].date)}
          </text>
          <text x={width - pad.right} y={height - 8} className="seo-chart-tick" textAnchor="end">
            {shortDate(points[points.length - 1].date)}
          </text>
        </svg>
        {activeValue ? (
          <p className="seo-chart-tip">
            <strong>{activeValue.date}</strong>
            <span>
              {activeValue.value == null ? "No final data" : format(activeValue.value)}
            </span>
          </p>
        ) : null}
      </div>
    </figure>
  );
}

export function Sparkline({
  values,
  color,
}: {
  values: (number | null)[];
  color: string;
}) {
  const numeric = values.filter((value): value is number => value != null);
  if (numeric.length < 2) return null;
  const min = Math.min(...numeric);
  const max = Math.max(...numeric);
  const span = max - min || 1;
  const d = values
    .map((value, index) => {
      if (value == null) return null;
      const x = (index / Math.max(values.length - 1, 1)) * 120;
      const y = 4 + (1 - (value - min) / span) * 24;
      return { x, y };
    })
    .filter((point): point is { x: number; y: number } => Boolean(point))
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`,
    )
    .join(" ");
  return (
    <svg className="seo-spark" viewBox="0 0 120 32" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" />
    </svg>
  );
}
