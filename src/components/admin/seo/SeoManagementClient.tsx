"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/admin/ui";
import { adminFetch } from "@/lib/admin/fetch";
import { formatIst } from "@/lib/seo/dates";
import {
  OUTREACH_PLATFORMS,
  PLATFORM_LABELS,
  SECTION_KEYS,
  SECTION_LABELS,
  SITE_PAGES,
  pageUrl,
  type OutreachRow,
  type PublicSettings,
  type SectionKey,
  type SectionVisibility,
} from "@/lib/seo/types";

const GOOGLE_MESSAGES: Record<string, string> = {
  connected: "Google is connected for this property.",
  property:
    "Google connected, but that account cannot read this property. Connect an account that has it.",
  not_configured:
    "The Google client, redirect address, or token key is not set on the server yet.",
  unauthorized: "Sign in to the admin panel, then connect Google.",
  state: "The connection attempt expired. Try again.",
  no_refresh: "Google did not return a refresh token. Connect again and approve access.",
  invalid_grant: "The Google connection expired. Connect again.",
  exchange: "Google did not complete the connection. Try again.",
};

type ActivityForm = {
  platform: string;
  date: string;
  pagePath: string;
  shortTitle: string;
  ourPage: string;
  postedUrl: string;
  notes: string;
};

const emptyActivity = (): ActivityForm => ({
  platform: "linkedin",
  date: new Date().toISOString().slice(0, 10),
  pagePath: "",
  shortTitle: "",
  ourPage: "",
  postedUrl: "",
  notes: "",
});

function connectionTone(settings: PublicSettings) {
  if (!settings.configured) return "info";
  if (settings.propertyReady) return "good";
  if (settings.connected) return "warn";
  return "neutral";
}

function connectionLabel(settings: PublicSettings) {
  if (!settings.configured) return "Not configured";
  if (!settings.connected) return "Not connected";
  return "Connected";
}

export function SeoManagementClient() {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [sections, setSections] = useState<SectionVisibility | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [entries, setEntries] = useState<OutreachRow[]>([]);
  const [total, setTotal] = useState(0);
  const [activity, setActivity] = useState<ActivityForm>(emptyActivity);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingActivity, setSavingActivity] = useState(false);
  const [activityMessage, setActivityMessage] = useState<string | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const googleCode = useSearchParams().get("google");
  const googleMessage =
    googleCode && GOOGLE_MESSAGES[googleCode] ? GOOGLE_MESSAGES[googleCode] : null;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [settingsRes, outreachRes] = await Promise.all([
        adminFetch("/api/admin/seo/settings"),
        adminFetch("/api/admin/seo/outreach?limit=100"),
      ]);
      if (cancelled) return;
      if (settingsRes.ok) {
        const next = (await settingsRes.json()) as PublicSettings;
        setSettings(next);
        setSections(next.sections);
        if (next.lastConnectionError && googleCode !== "connected") {
          setError(next.lastConnectionError);
        }
      }
      if (outreachRes.ok) {
        const body = (await outreachRes.json()) as {
          total: number;
          rows: OutreachRow[];
        };
        setEntries(body.rows);
        setTotal(body.total);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [googleCode]);

  async function saveSections() {
    if (!sections) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    const response = await adminFetch("/api/admin/seo/settings", {
      method: "POST",
      body: JSON.stringify({ sections }),
    });
    setSaving(false);
    if (!response.ok) {
      setError("Sections could not be saved.");
      return;
    }
    const next = (await response.json()) as PublicSettings;
    setSettings(next);
    setSections(next.sections);
    setMessage("Saved. Hidden sections leave the dashboard and the downloads.");
  }

  async function checkData() {
    setChecking(true);
    setError(null);
    const response = await adminFetch("/api/admin/seo/check", { method: "POST" });
    setChecking(false);
    if (!response.ok) {
      setError("Search Console could not be checked.");
      return;
    }
    const next = (await response.json()) as PublicSettings;
    setSettings(next);
    setSections(next.sections);
    setMessage(
      next.lastFinalDate
        ? `Newest final date Search Console has published: ${next.lastFinalDate} (Pacific Time). Checked ${formatIst(next.lastFetchAt)}.`
        : "Checked. Search Console has not published performance numbers yet.",
    );
    if (next.lastConnectionError) setError(next.lastConnectionError);
  }

  async function disconnect() {
    if (!window.confirm("Disconnect Google from this dashboard?")) return;
    setDisconnecting(true);
    setError(null);
    const response = await adminFetch("/api/admin/seo/google/disconnect", {
      method: "POST",
    });
    setDisconnecting(false);
    if (!response.ok) {
      setError("Google could not be disconnected.");
      return;
    }
    const next = (await response.json()) as PublicSettings;
    setSettings(next);
    setMessage("Google is disconnected.");
  }

  function onPage(path: string) {
    setActivity((current) => ({
      ...current,
      pagePath: path,
      ourPage: path ? pageUrl(path) : current.ourPage,
    }));
  }

  function edit(entry: OutreachRow) {
    setEditingId(entry.id);
    setActivity({
      platform: entry.platform,
      date: entry.date || "",
      pagePath: entry.pagePath || "",
      shortTitle: entry.shortTitle || "",
      ourPage: entry.ourPage || "",
      postedUrl: entry.postedUrl,
      notes: entry.notes || "",
    });
    setActivityError(null);
    setActivityMessage(null);
  }

  async function saveActivity() {
    setSavingActivity(true);
    setActivityError(null);
    setActivityMessage(null);
    const response = await adminFetch(
      editingId ? `/api/admin/seo/outreach/${editingId}` : "/api/admin/seo/outreach",
      {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify(activity),
      },
    );
    setSavingActivity(false);
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      entry?: OutreachRow;
    } | null;
    if (!response.ok || !body?.entry) {
      setActivityError(body?.error || "The entry could not be saved.");
      return;
    }
    setEntries((current) => {
      if (editingId) return current.map((row) => (row.id === editingId ? body.entry! : row));
      return [body.entry!, ...current];
    });
    if (!editingId) setTotal((count) => count + 1);
    setEditingId(null);
    setActivity(emptyActivity());
    setActivityMessage(editingId ? "Entry updated." : "Entry added. It shows on the dashboard.");
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this outreach entry?")) return;
    const response = await adminFetch(`/api/admin/seo/outreach/${id}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      setActivityError("The entry could not be deleted.");
      return;
    }
    setEntries((current) => current.filter((row) => row.id !== id));
    setTotal((count) => Math.max(0, count - 1));
    if (editingId === id) {
      setEditingId(null);
      setActivity(emptyActivity());
    }
  }

  return (
    <div className="seo-admin">
      <PageHeader
        title="SEO management"
        description="Connect Google, choose which dashboard sections are on, and log off-site promotion."
        actions={
          <Link href="/admin/seo" className="admin-btn admin-btn-outline">
            Open dashboard
          </Link>
        }
      />

      {googleMessage || message ? (
        <p className="seo-banner seo-banner--good">{googleMessage || message}</p>
      ) : null}
      {error ? <p className="seo-banner seo-banner--bad">{error}</p> : null}

      <section className="seo-section seo-section--green">
        <header className="seo-section-head">
          <p className="seo-kicker">Google Search Console</p>
          <h2>Connection</h2>
          <p>
            Performance numbers are read only from{" "}
            <strong>{settings?.property || "https://madhavam.ewdevelopers.com/"}</strong>.
            Other properties on the Google account are not listed.
          </p>
        </header>
        {settings ? (
          <div className="seo-connection">
            <p className={`seo-connection-badge seo-connection-badge--${connectionTone(settings)}`}>
              {connectionLabel(settings)}
            </p>
            <dl className="seo-facts">
              <div>
                <dt>Property</dt>
                <dd>{settings.property}</dd>
              </div>
              <div>
                <dt>Connected since</dt>
                <dd>{settings.connectedAt ? formatIst(settings.connectedAt) : "—"}</dd>
              </div>
              <div>
                <dt>Last fetch</dt>
                <dd>{formatIst(settings.lastFetchAt)}</dd>
              </div>
              <div>
                <dt>Newest final date</dt>
                <dd>
                  {settings.lastFinalDate
                    ? `${settings.lastFinalDate} (Pacific Time)`
                    : "—"}
                </dd>
              </div>
            </dl>
            <div className="seo-toolbar-actions">
              {settings.configured ? (
                <a className="admin-btn" href="/api/admin/seo/google/start">
                  {settings.connected ? "Reconnect Google" : "Connect Google"}
                </a>
              ) : (
                <button type="button" className="admin-btn" disabled>
                  Connect Google
                </button>
              )}
              <button
                type="button"
                className="admin-btn admin-btn-outline"
                onClick={() => void checkData()}
                disabled={!settings.propertyReady || checking}
              >
                {checking ? "Checking…" : "Check for data"}
              </button>
              {settings.connected ? (
                <button
                  type="button"
                  className="admin-btn-danger-ghost"
                  onClick={() => void disconnect()}
                  disabled={disconnecting}
                >
                  {disconnecting ? "Disconnecting…" : "Disconnect"}
                </button>
              ) : null}
            </div>
            {!settings.configured ? (
              <p className="seo-note">
                Not configured means the server is still missing the Google client id, client
                secret, redirect address, or token key.
              </p>
            ) : null}
            {settings.configured && !settings.connected ? (
              <p className="seo-note">
                Not connected means the site is ready. Connect a Google account that can read
                this property.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="seo-loading">Loading connection…</p>
        )}
      </section>

      <section className="seo-section seo-section--gold">
        <header className="seo-section-head">
          <p className="seo-kicker">Off the site</p>
          <h2>{editingId ? "Edit outreach" : "Log off-page work"}</h2>
          <p>
            {total === 1 ? "1 entry" : `${total} entries`} in the log.
          </p>
        </header>
        <div className="seo-form">
          <label className="seo-field">
            <span>Platform</span>
            <select
              className="admin-select"
              value={activity.platform}
              onChange={(event) =>
                setActivity({ ...activity, platform: event.target.value })
              }
            >
              {OUTREACH_PLATFORMS.map((platform) => (
                <option key={platform} value={platform}>
                  {PLATFORM_LABELS[platform]}
                </option>
              ))}
            </select>
          </label>
          <label className="seo-field">
            <span>Date</span>
            <input
              className="admin-input"
              type="date"
              value={activity.date}
              onChange={(event) => setActivity({ ...activity, date: event.target.value })}
            />
          </label>
          <label className="seo-field">
            <span>Page on this site</span>
            <select
              className="admin-select"
              value={activity.pagePath}
              onChange={(event) => onPage(event.target.value)}
            >
              <option value="">None</option>
              {SITE_PAGES.map((page) => (
                <option key={page.path} value={page.path}>
                  {page.label}
                </option>
              ))}
            </select>
          </label>
          <label className="seo-field">
            <span>Short title</span>
            <input
              className="admin-input"
              value={activity.shortTitle}
              onChange={(event) =>
                setActivity({ ...activity, shortTitle: event.target.value })
              }
            />
          </label>
          <label className="seo-field seo-field--wide">
            <span>This site&apos;s page address</span>
            <input
              className="admin-input"
              value={activity.ourPage}
              onChange={(event) =>
                setActivity({ ...activity, ourPage: event.target.value })
              }
            />
          </label>
          <label className="seo-field seo-field--wide">
            <span>Address of the outside post</span>
            <input
              className="admin-input"
              value={activity.postedUrl}
              onChange={(event) =>
                setActivity({ ...activity, postedUrl: event.target.value })
              }
              required
            />
          </label>
          <label className="seo-field seo-field--wide">
            <span>Notes</span>
            <textarea
              className="admin-textarea"
              value={activity.notes}
              onChange={(event) => setActivity({ ...activity, notes: event.target.value })}
            />
          </label>
        </div>
        {activityMessage ? <p className="admin-status is-ok">{activityMessage}</p> : null}
        {activityError ? <p className="admin-status is-error">{activityError}</p> : null}
        <div className="seo-toolbar-actions">
          <button
            type="button"
            className="admin-btn"
            onClick={() => void saveActivity()}
            disabled={savingActivity}
          >
            {savingActivity ? "Saving…" : editingId ? "Update entry" : "Save entry"}
          </button>
          {editingId ? (
            <button
              type="button"
              className="admin-btn admin-btn-outline"
              onClick={() => {
                setEditingId(null);
                setActivity(emptyActivity());
              }}
            >
              Cancel
            </button>
          ) : null}
        </div>
        {entries.length ? (
          <div className="seo-table-wrap">
            <table className="seo-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Platform</th>
                  <th>Page</th>
                  <th>Outside post</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{entry.date || "—"}</td>
                    <td>{entry.platformLabel}</td>
                    <td>{entry.pageLabel || "—"}</td>
                    <td className="seo-table-label">
                      <a href={entry.postedUrl} target="_blank" rel="noreferrer">
                        {entry.shortTitle || entry.postedUrl}
                      </a>
                    </td>
                    <td className="seo-row-actions">
                      <button type="button" className="admin-btn admin-btn-outline" onClick={() => edit(entry)}>
                        Edit
                      </button>
                      <button type="button" className="admin-btn-danger-ghost" onClick={() => void remove(entry.id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="seo-empty">No outreach logged yet.</p>
        )}
      </section>

      <section className="seo-section seo-section--navy">
        <header className="seo-section-head">
          <p className="seo-kicker">What the report includes</p>
          <h2>Dashboard sections</h2>
          <p>These switches apply to every admin user, the on-screen report, and downloads.</p>
        </header>
        {sections ? (
          <div className="seo-toggles">
            {SECTION_KEYS.map((key: SectionKey) => (
              <label key={key} className={`seo-toggle${sections[key] ? " is-on" : ""}`}>
                <span>{SECTION_LABELS[key]}</span>
                <span className="seo-toggle-side">
                  <span>{sections[key] ? "On" : "Off"}</span>
                  <input
                    type="checkbox"
                    checked={sections[key]}
                    onChange={(event) =>
                      setSections({ ...sections, [key]: event.target.checked })
                    }
                  />
                </span>
              </label>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          className="admin-btn"
          onClick={() => void saveSections()}
          disabled={!sections || saving}
        >
          {saving ? "Saving…" : "Save sections"}
        </button>
      </section>
    </div>
  );
}
