"use client";

import {
  PRESET_LABELS,
  RANGE_PRESETS,
  SEARCH_TYPE_LABELS,
  SEARCH_TYPES,
  type RangePreset,
  type SearchType,
} from "@/lib/seo/types";

export function FilterBar({
  preset,
  searchType,
  refreshing,
  onPreset,
  onSearchType,
  onRefresh,
}: {
  preset: RangePreset;
  searchType: SearchType;
  refreshing: boolean;
  onPreset: (preset: RangePreset) => void;
  onSearchType: (type: SearchType) => void;
  onRefresh: () => void;
}) {
  const query = `preset=${preset}&type=${searchType}`;
  return (
    <div className="seo-toolbar">
      <label className="seo-field">
        <span>Date range</span>
        <select
          className="admin-select"
          value={preset}
          onChange={(event) => onPreset(event.target.value as RangePreset)}
        >
          {RANGE_PRESETS.map((item) => (
            <option key={item} value={item}>
              {PRESET_LABELS[item]}
            </option>
          ))}
        </select>
      </label>
      <label className="seo-field">
        <span>Search type</span>
        <select
          className="admin-select"
          value={searchType}
          onChange={(event) => onSearchType(event.target.value as SearchType)}
        >
          {SEARCH_TYPES.map((item) => (
            <option key={item} value={item}>
              {SEARCH_TYPE_LABELS[item]}
            </option>
          ))}
        </select>
      </label>
      <div className="seo-toolbar-actions">
        <button
          type="button"
          className="admin-btn"
          onClick={onRefresh}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing…" : "Refresh from Google"}
        </button>
        <a className="admin-btn admin-btn-outline" href={`/api/admin/seo/export?format=xlsx&${query}`}>
          Excel
        </a>
        <a className="admin-btn admin-btn-outline" href={`/api/admin/seo/export?format=pdf&${query}`}>
          PDF
        </a>
      </div>
    </div>
  );
}
