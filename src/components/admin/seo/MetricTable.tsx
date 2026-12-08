"use client";

import { useState, type ReactNode } from "react";
import {
  positionBand,
  sortByMetric,
  type MetricSortKey,
  type SortDirection,
} from "@/lib/seo/display";
import { formatCtr, formatInt, formatPosition } from "@/lib/seo/format";
import type { MetricRow } from "@/lib/seo/types";

const COLUMNS: { key: MetricSortKey; label: string; numeric: boolean }[] = [
  { key: "label", label: "Label", numeric: false },
  { key: "clicks", label: "Clicks", numeric: true },
  { key: "impressions", label: "Impressions", numeric: true },
  { key: "ctr", label: "CTR", numeric: true },
  { key: "position", label: "Position", numeric: true },
];

export function MetricTable({
  rows,
  labelHeader,
  labelOf,
  initialKey = "clicks",
  initialDirection = "desc",
  renderLabel,
  trailing,
}: {
  rows: MetricRow[];
  labelHeader: string;
  labelOf: (row: MetricRow) => string;
  initialKey?: MetricSortKey;
  initialDirection?: SortDirection;
  renderLabel?: (row: MetricRow) => ReactNode;
  trailing?: (row: MetricRow) => ReactNode;
}) {
  const [sort, setSort] = useState<{ key: MetricSortKey; direction: SortDirection }>({
    key: initialKey,
    direction: initialDirection,
  });
  const sorted = sortByMetric(rows, sort.key, sort.direction, labelOf);
  const maxCtr = Math.max(...rows.map((row) => row.ctr), 0.01);

  function toggle(key: MetricSortKey) {
    setSort((current) => {
      if (current.key === key) {
        return { key, direction: current.direction === "asc" ? "desc" : "asc" };
      }
      return { key, direction: key === "label" ? "asc" : "desc" };
    });
  }

  if (!rows.length) return <p className="seo-empty">Nothing in this list.</p>;

  return (
    <div className="seo-table-wrap">
      <table className="seo-table">
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <th
                key={column.key}
                aria-sort={
                  sort.key === column.key
                    ? sort.direction === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
              >
                <button
                  type="button"
                  className="seo-sort"
                  onClick={() => toggle(column.key)}
                >
                  {column.key === "label" ? labelHeader : column.label}
                  {sort.key === column.key
                    ? sort.direction === "asc"
                      ? " ↑"
                      : " ↓"
                    : ""}
                </button>
              </th>
            ))}
            {trailing ? <th>Share</th> : null}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.label}>
              <td className="seo-table-label">
                {renderLabel ? renderLabel(row) : labelOf(row)}
              </td>
              <td className="seo-num">{formatInt(row.clicks)}</td>
              <td className="seo-num">{formatInt(row.impressions)}</td>
              <td
                className="seo-num"
                style={{
                  background: `color-mix(in srgb, var(--seo-ctr) ${Math.round((row.ctr / maxCtr) * 28)}%, white)`,
                }}
              >
                {formatCtr(row.ctr)}
              </td>
              <td className="seo-num">
                <span className={`seo-pos seo-pos--${positionBand(row.position)}`}>
                  {formatPosition(row.position)}
                </span>
              </td>
              {trailing ? <td className="seo-share-cell">{trailing(row)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
