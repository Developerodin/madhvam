"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/admin/ui";
import { adminFetch } from "@/lib/admin/fetch";
import { BarList } from "@/components/admin/seo/BarList";
import { ComboChart } from "@/components/admin/seo/ComboChart";
import { DonutChart } from "@/components/admin/seo/DonutChart";
import { FilterBar } from "@/components/admin/seo/FilterBar";
import { JumpNav } from "@/components/admin/seo/JumpNav";
import { KpiCard } from "@/components/admin/seo/KpiCard";
import { LineAreaChart } from "@/components/admin/seo/LineAreaChart";
import { MetricTable } from "@/components/admin/seo/MetricTable";
import { StatusPill } from "@/components/admin/seo/StatusPill";
import { formatIst } from "@/lib/seo/dates";
import {
  FILE_STATE_LABELS,
  countryLabel,
  deviceName,
  errorTone,
  fileStateTone,
  impressionShare,
  warningTone,
} from "@/lib/seo/display";
import { formatCtr, formatInt, formatPosition, formatShare } from "@/lib/seo/format";
import {
  RANGE_PRESETS,
  SEARCH_TYPES,
  type DashboardData,
  type FileCheck,
  type GscReport,
  type RangePreset,
  type SearchType,
  type SitemapRow,
} from "@/lib/seo/types";

const presetOf = (value: string | null): RangePreset =>
  RANGE_PRESETS.includes(value as RangePreset) ? (value as RangePreset) : "28";

const typeOf = (value: string | null): SearchType =>
  SEARCH_TYPES.includes(value as SearchType) ? (value as SearchType) : "web";

function hasSeries(gsc: GscReport | null) {
  return Boolean(
    gsc && (gsc.status === "ready" || gsc.status === "stale") && gsc.byDate.length,
  );
}

function bannerTone(gsc: GscReport) {
  if (gsc.status === "ready" && gsc.unpublished) return "info";
  if (gsc.status === "ready") return "good";
  if (gsc.status === "stale" || gsc.status === "empty") return "warn";
  if (gsc.status === "not_configured" || gsc.status === "not_connected") return "info";
  return "bad";
}

function Section({
  id,
  kicker,
  title,
  description,
  accent,
  children,
}: {
  id: string;
  kicker: string;
  title: string;
  description?: string;
  accent: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={`seo-section seo-section--${accent}`}>
      <header className="seo-section-head">
        <p className="seo-kicker">{kicker}</p>
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </header>
      {children}
    </section>
  );
}

function pathOf(url: string) {
  try {
    return new URL(url).pathname || url;
  } catch {
    return url;
  }
}

function ShareBar({ value }: { value: number }) {
  return (
    <span className="seo-share">
      <span className="seo-share-track">
        <span style={{ width: `${Math.min(100, Math.max(value, 0))}%` }} />
      </span>
      <span>{formatShare(value)}</span>
    </span>
  );
}

function SitemapTable({ rows }: { rows: SitemapRow[] }) {
  const [key, setKey] = useState<"path" | "lastDownloaded" | "errors" | "warnings">(
    "errors",
  );
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const sorted = [...rows].sort((a, b) => {
    const factor = direction === "asc" ? 1 : -1;
    if (key === "path" || key === "lastDownloaded") {
      return (a[key] || "").localeCompare(b[key] || "") * factor;
    }
    return (a[key] - b[key]) * factor;
  });

  function toggle(next: typeof key) {
    if (key === next) setDirection((current) => (current === "asc" ? "desc" : "asc"));
    else {
      setKey(next);
      setDirection(next === "path" ? "asc" : "desc");
    }
  }

  return (
    <div className="seo-table-wrap">
      <table className="seo-table">
        <thead>
          <tr>
            {(
              [
                ["path", "Path"],
                ["lastDownloaded", "Last downloaded"],
                ["errors", "Errors"],
                ["warnings", "Warnings"],
              ] as const
            ).map(([id, label]) => (
              <th key={id} aria-sort={key === id ? (direction === "asc" ? "ascending" : "descending") : "none"}>
                <button type="button" className="seo-sort" onClick={() => toggle(id)}>
                  {label}
                  {key === id ? (direction === "asc" ? " ↑" : " ↓") : ""}
                </button>
              </th>
            ))}
            <th>Pending</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.path}>
              <td className="seo-table-label">{row.path}</td>
              <td>{row.lastDownloaded ? row.lastDownloaded.slice(0, 10) : "—"}</td>
              <td>
                <StatusPill tone={errorTone(row.errors)}>{formatInt(row.errors)}</StatusPill>
              </td>
              <td>
                <StatusPill tone={warningTone(row.warnings)}>
                  {formatInt(row.warnings)}
                </StatusPill>
              </td>
              <td>{row.pending ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FileRow({ file }: { file: FileCheck }) {
  return (
    <tr>
      <td className="seo-table-label">
        <a href={file.url} target="_blank" rel="noreferrer">
          {file.path}
        </a>
      </td>
      <td>
        <StatusPill tone={fileStateTone(file.state)}>{FILE_STATE_LABELS[file.state]}</StatusPill>
      </td>
      <td>{file.detail}</td>
    </tr>
  );
}

export function SeoDashboardClient() {
  const params = useSearchParams();
  const preset = presetOf(params.get("preset"));
  const searchType = typeOf(params.get("type"));
  return (
    <DashboardReport
      key={`${preset}:${searchType}`}
      preset={preset}
      searchType={searchType}
    />
  );
}

function DashboardReport({
  preset,
  searchType,
}: {
  preset: RangePreset;
  searchType: SearchType;
}) {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const requestId = useRef(0);

  const replaceQuery = useCallback(
    (nextPreset: RangePreset, nextType: SearchType) => {
      const query = new URLSearchParams({ preset: nextPreset, type: nextType });
      router.replace(`/admin/seo?${query.toString()}`);
    },
    [router],
  );

  useEffect(() => {
    const id = ++requestId.current;
    const controller = new AbortController();

    async function pull(mode: "view" | "refresh" | "force") {
      const query = new URLSearchParams({ preset, type: searchType });
      if (mode !== "view") query.set("refresh", "1");
      if (mode === "force") query.set("force", "1");
      const response = await adminFetch(`/api/admin/seo/dashboard?${query}`, {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("refresh");
      return (await response.json()) as DashboardData;
    }

    void (async () => {
      try {
        const first = await pull("view");
        if (id !== requestId.current) return;
        setData(first);
        setNotice(null);
        setLoading(false);
        if (first.refresh.gsc || first.refresh.files || first.refresh.pages) {
          setRefreshing(true);
          try {
            const next = await pull("refresh");
            if (id !== requestId.current) return;
            setData(next);
          } catch (error) {
            if (id !== requestId.current) return;
            if (error instanceof Error && error.name === "AbortError") return;
            setNotice(
              "Google could not be reached. The numbers already on screen stay in place.",
            );
          } finally {
            if (id === requestId.current) setRefreshing(false);
          }
        }
      } catch (error) {
        if (id !== requestId.current) return;
        if (error instanceof Error && error.name === "AbortError") return;
        setLoading(false);
        setNotice("The dashboard could not be loaded.");
      }
    })();

    return () => controller.abort();
  }, [preset, searchType]);

  async function refreshNow() {
    const id = ++requestId.current;
    setRefreshing(true);
    setNotice(null);
    try {
      const query = new URLSearchParams({
        preset,
        type: searchType,
        refresh: "1",
        force: "1",
      });
      const response = await adminFetch(`/api/admin/seo/dashboard?${query}`);
      if (id !== requestId.current) return;
      if (!response.ok) throw new Error("refresh");
      setData((await response.json()) as DashboardData);
    } catch {
      if (id !== requestId.current) return;
      setNotice("Google could not be reached. The numbers already on screen stay in place.");
    } finally {
      if (id === requestId.current) setRefreshing(false);
    }
  }

  const gsc = data?.gsc ?? null;
  const sections = data?.sections;
  const series = hasSeries(gsc);
  const jumps: { id: string; label: string }[] = [];
  if (sections?.searchConsole) {
    jumps.push({ id: "performance", label: "Performance" });
    if (series) {
      jumps.push(
        { id: "queries", label: "Queries" },
        { id: "countries", label: "Countries" },
        { id: "devices", label: "Devices" },
        { id: "sitemaps", label: "Sitemaps" },
      );
    }
  }
  if (sections?.topPages) jumps.push({ id: "pages", label: "Top pages" });
  if (sections?.pageSeo) jumps.push({ id: "page-seo", label: "Page SEO" });
  if (sections?.files) jumps.push({ id: "files", label: "Live files" });
  if (sections?.outreach) jumps.push({ id: "outreach", label: "Outreach" });

  const deviceTotal = gsc?.devices.reduce((sum, row) => sum + row.impressions, 0) ?? 0;
  const sitemapErrors = gsc?.sitemaps.reduce((sum, row) => sum + row.errors, 0) ?? 0;

  return (
    <div className="seo-admin">
      <PageHeader
        title="SEO dashboard"
        description="Search performance for the Madhavam property, plus checks of the live site. Search Console dates are Pacific Time."
        actions={
          <Link href="/admin/seo-management" className="admin-btn admin-btn-outline">
            SEO management
          </Link>
        }
      />

      <FilterBar
        preset={preset}
        searchType={searchType}
        refreshing={refreshing}
        onPreset={(next) => replaceQuery(next, searchType)}
        onSearchType={(next) => replaceQuery(preset, next)}
        onRefresh={() => void refreshNow()}
      />

      {notice ? <p className="seo-banner seo-banner--warn">{notice}</p> : null}
      {loading && !data ? <p className="seo-loading">Loading the report…</p> : null}

      {data && gsc && sections?.searchConsole && gsc.message ? (
        <p className={`seo-banner seo-banner--${bannerTone(gsc)}`}>
          {gsc.message}
          {gsc.fetchedAt ? ` Last fetched ${formatIst(gsc.fetchedAt)}.` : ""}
        </p>
      ) : null}

      {data ? <JumpNav items={jumps} /> : null}

      {sections?.searchConsole && gsc ? (
        <Section
          id="performance"
          kicker="Search Console"
          title="Search performance"
          accent="green"
          description={`${gsc.property} · ${gsc.requestedStart} to ${gsc.requestedEnd} · ${gsc.searchType}`}
        >
          {series && gsc.totals ? (
            <>
              <div className="seo-kpis">
                <KpiCard
                  tone="clicks"
                  label="Clicks"
                  value={formatInt(gsc.totals.clicks)}
                  hint="Visits from a search result"
                  series={gsc.byDate.map((point) => point.clicks)}
                />
                <KpiCard
                  tone="impressions"
                  label="Impressions"
                  value={formatInt(gsc.totals.impressions)}
                  hint="Times a result was shown"
                  series={gsc.byDate.map((point) => point.impressions)}
                />
                <KpiCard
                  tone="ctr"
                  label="CTR"
                  value={formatCtr(gsc.totals.ctr)}
                  hint="Share of impressions that were clicked"
                  series={gsc.byDate.map((point) => point.ctr)}
                />
                <KpiCard
                  tone="position"
                  label="Average position"
                  value={formatPosition(gsc.totals.position)}
                  hint="Lower is better"
                  series={gsc.byDate.map((point) => point.position)}
                />
              </div>
              <div className="seo-chart-grid">
                <LineAreaChart
                  label="Clicks"
                  color="var(--seo-clicks)"
                  format={formatInt}
                  points={gsc.byDate.map((point) => ({
                    date: point.date,
                    value: point.clicks,
                  }))}
                />
                <LineAreaChart
                  label="Impressions"
                  color="var(--seo-impressions)"
                  format={formatInt}
                  points={gsc.byDate.map((point) => ({
                    date: point.date,
                    value: point.impressions,
                  }))}
                />
                <LineAreaChart
                  label="CTR"
                  color="var(--seo-ctr)"
                  format={formatCtr}
                  points={gsc.byDate.map((point) => ({
                    date: point.date,
                    value: point.ctr,
                  }))}
                />
                <LineAreaChart
                  label="Position"
                  color="var(--seo-position)"
                  format={formatPosition}
                  invert
                  points={gsc.byDate.map((point) => ({
                    date: point.date,
                    value: point.position,
                  }))}
                />
              </div>
              <ComboChart points={gsc.byDate} />
              <details className="seo-details">
                <summary>Daily numbers ({formatInt(gsc.byDate.length)} days)</summary>
                <div className="seo-table-wrap">
                  <table className="seo-table">
                    <thead>
                      <tr>
                        <th>Date (Pacific Time)</th>
                        <th>Clicks</th>
                        <th>Impressions</th>
                        <th>CTR</th>
                        <th>Position</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gsc.byDate.map((point) => (
                        <tr key={point.date}>
                          <td>{point.date}</td>
                          <td className="seo-num">{formatInt(point.clicks)}</td>
                          <td className="seo-num">{formatInt(point.impressions)}</td>
                          <td className="seo-num">{formatCtr(point.ctr)}</td>
                          <td className="seo-num">{formatPosition(point.position)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : (
            <p className="seo-empty">
              {gsc.message ||
                "Search Console has not published performance data for this range. An empty range is not shown as zero clicks."}
            </p>
          )}
        </Section>
      ) : null}

      {sections?.searchConsole && series && gsc ? (
        <Section
          id="queries"
          kicker="What people typed"
          title="Queries"
          accent="gold"
          description="Top phrases Google returned. Adding the rows together will not equal the totals above."
        >
          {gsc.dimensionNotes.queries ? (
            <p className="seo-note">{gsc.dimensionNotes.queries}</p>
          ) : (
            <BarList
              label="Top queries by clicks"
              rows={[...gsc.queries]
                .sort((a, b) => b.clicks - a.clicks)
                .slice(0, 8)
                .map((row) => ({
                  label: row.label,
                  value: row.clicks,
                  display: formatInt(row.clicks),
                }))}
            />
          )}
          <MetricTable rows={gsc.queries} labelHeader="Query" labelOf={(row) => row.label} />
        </Section>
      ) : null}

      {sections?.searchConsole && series && gsc ? (
        <Section
          id="countries"
          kicker="Where the impression was seen"
          title="Countries"
          accent="navy"
        >
          {gsc.dimensionNotes.countries ? (
            <p className="seo-note">{gsc.dimensionNotes.countries}</p>
          ) : (
            <BarList
              label="Impressions by country"
              rows={[...gsc.countries]
                .sort((a, b) => b.impressions - a.impressions)
                .slice(0, 8)
                .map((row) => ({
                  label: countryLabel(row.label),
                  value: row.impressions,
                  display: formatInt(row.impressions),
                }))}
            />
          )}
          <MetricTable
            rows={gsc.countries}
            labelHeader="Country"
            labelOf={(row) => countryLabel(row.label)}
            renderLabel={(row) => countryLabel(row.label)}
          />
        </Section>
      ) : null}

      {sections?.searchConsole && series && gsc ? (
        <Section id="devices" kicker="How people searched" title="Devices" accent="teal">
          {gsc.dimensionNotes.devices ? (
            <p className="seo-note">{gsc.dimensionNotes.devices}</p>
          ) : (
            <DonutChart
              rows={gsc.devices.map((row) => ({
                label: deviceName(row.label),
                value: row.impressions,
              }))}
            />
          )}
          <MetricTable
            rows={gsc.devices}
            labelHeader="Device"
            labelOf={(row) => deviceName(row.label)}
            renderLabel={(row) => deviceName(row.label)}
            initialKey="impressions"
            trailing={(row) => (
              <ShareBar value={impressionShare(row.impressions, deviceTotal)} />
            )}
          />
        </Section>
      ) : null}

      {sections?.searchConsole && gsc && (series || gsc.sitemaps.length > 0 || gsc.sitemapError) ? (
        <Section
          id="sitemaps"
          kicker="Google's record"
          title="Sitemaps"
          accent="burgundy"
          description="This is the list Search Console has on file. It is separate from whether the file is on the site."
        >
          {gsc.sitemapError ? <p className="seo-banner seo-banner--warn">{gsc.sitemapError}</p> : null}
          {sitemapErrors > 0 ? (
            <p className="seo-banner seo-banner--bad">
              Google reports {formatInt(sitemapErrors)}{" "}
              {sitemapErrors === 1 ? "sitemap error" : "sitemap errors"}.
            </p>
          ) : null}
          {gsc.sitemaps.length ? (
            <SitemapTable rows={gsc.sitemaps} />
          ) : (
            <p className="seo-empty">Google has no sitemaps on record for this property.</p>
          )}
        </Section>
      ) : null}

      {sections?.topPages && gsc ? (
        <Section
          id="pages"
          kicker="Pages in the top results"
          title="Top performing pages"
          accent="terracotta"
          description="Only the page addresses inside the top results Google returned. This is not a ranking of every page."
        >
          {series ? (
            <>
              {gsc.dimensionNotes.pages ? (
                <p className="seo-note">{gsc.dimensionNotes.pages}</p>
              ) : (
                <p className="seo-note">
                  Showing up to {formatInt(gsc.pageRowLimit)} pages. Adding them together will not
                  equal the property totals.
                </p>
              )}
              <MetricTable
                rows={gsc.topPages}
                labelHeader="Page"
                labelOf={(row) => pathOf(row.label)}
                renderLabel={(row) => (
                  <a href={row.label} target="_blank" rel="noreferrer">
                    {pathOf(row.label)}
                  </a>
                )}
              />
            </>
          ) : (
            <p className="seo-empty">
              {gsc.message || "No page performance is available for this range."}
            </p>
          )}
        </Section>
      ) : null}

      {sections?.pageSeo ? (
        <Section
          id="page-seo"
          kicker="On-page details"
          title="Page SEO check"
          accent="violet"
          description="A check of pages listed in the live sitemap. Home title and description are edited in Settings. Other pages are set in the site code."
        >
          {!data?.pageSeo ? (
            <p className="seo-empty">Pages have not been checked yet.</p>
          ) : (
            <>
              <p className="seo-note">
                Checked {formatIst(data.pageSeo.checkedAt)}. {formatInt(data.pageSeo.checked)}{" "}
                {data.pageSeo.checked === 1 ? "page" : "pages"} from the sitemap.
              </p>
              {data.pageSeo.error ? (
                <p className="seo-banner seo-banner--warn">{data.pageSeo.error}</p>
              ) : null}
              {!data.pageSeo.rows.length && !data.pageSeo.error ? (
                <p className="seo-empty seo-empty--good">
                  Every checked page has the details a search result is expected to carry.
                </p>
              ) : null}
              {data.pageSeo.rows.length ? (
                <div className="seo-table-wrap">
                  <table className="seo-table">
                    <thead>
                      <tr>
                        <th>Page</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.pageSeo.rows.map((row) => (
                        <tr key={row.url}>
                          <td className="seo-table-label">
                            <a href={row.url} target="_blank" rel="noreferrer">
                              {row.title || row.path}
                            </a>
                            {row.path === "/" ? (
                              <Link href="/admin/settings">Edit home SEO</Link>
                            ) : null}
                          </td>
                          <td>
                            <ul className="seo-issue-list">
                              {row.issues.map((issue) => (
                                <li key={issue.code}>{issue.note}</li>
                              ))}
                            </ul>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          )}
        </Section>
      ) : null}

      {sections?.files ? (
        <Section
          id="files"
          kicker="Public addresses"
          title="Files on the live site"
          accent="gold"
          description="robots.txt, the sitemap, the answer-engine file, and the file written for automated agents."
        >
          {!data?.files ? (
            <p className="seo-empty">Live files have not been checked yet.</p>
          ) : (
            <>
              <p className="seo-note">Checked {formatIst(data.files.checkedAt)}.</p>
              {data.files.results.some((file) => file.state !== "present") ? (
                <p className="seo-banner seo-banner--warn">
                  A redirect or a failed check is not a healthy file.
                </p>
              ) : null}
              <div className="seo-table-wrap">
                <table className="seo-table">
                  <thead>
                    <tr>
                      <th>File</th>
                      <th>State</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.files.results.map((file) => (
                      <FileRow key={file.path} file={file} />
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Section>
      ) : null}

      {sections?.outreach ? (
        <Section
          id="outreach"
          kicker="Off the site"
          title="Outreach"
          accent="green"
          description="Promotion logged by the team. This is not Search Console data."
        >
          {!data?.outreach ? (
            <p className="seo-empty">Outreach could not be read.</p>
          ) : (
            <>
              <p className="seo-note">
                {data.outreach.total === 1
                  ? "1 entry"
                  : `${formatInt(data.outreach.total)} entries`}{" "}
                in the log.
                {data.outreach.total > data.outreach.rows.length
                  ? " The table is the latest set."
                  : ""}
              </p>
              {data.outreach.rows.length ? (
                <div className="seo-table-wrap">
                  <table className="seo-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Platform</th>
                        <th>Page</th>
                        <th>Outside post</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.outreach.rows.map((row) => (
                        <tr key={row.id}>
                          <td>{row.date || "—"}</td>
                          <td>{row.platformLabel}</td>
                          <td>{row.pageLabel || "—"}</td>
                          <td>
                            <a href={row.postedUrl} target="_blank" rel="noreferrer">
                              {row.shortTitle || row.postedUrl}
                            </a>
                          </td>
                          <td>{row.notes || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="seo-empty">No off-site posts logged yet.</p>
              )}
              <p className="seo-note">
                <Link href="/admin/seo-management">Add an entry on SEO management.</Link>
              </p>
            </>
          )}
        </Section>
      ) : null}
    </div>
  );
}
