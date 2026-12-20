import { useEffect, useMemo, useState } from "react";
import { isAxiosError } from "axios";
import { LuArrowUpRight, LuCopy, LuGlobe, LuRocket } from "react-icons/lu";
import api, { apiError, localTime } from "../services/api";
import { prepare } from "./preview";
import type { ProjectPanel } from "./StudioTools";

interface Site {
  slug: string | null;
  revision: number | null;
  published_at: string | null;
}

export default function DeployPanel({ url, saved, active, busy, onBusy, warning }:
  ProjectPanel & { active: string }) {
  const endpoint = url + "/publication";
  const [site, setSite] = useState<Site>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const link = site?.slug ? window.location.origin + "/?site=" + site.slug : "";
  const prepared = useMemo(() => {
    if (warning) return { error: warning, bundle: null };
    try {
      return prepare(saved.files, active);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Check your live preview before deploying.", bundle: null };
    }
  }, [active, saved.files, warning]);

  useEffect(() => {
    const controller = new AbortController();
    api.get<Site>(endpoint, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setSite(data);
    }).catch(err => {
      if (!controller.signal.aborted) setError(apiError(err, "Could not load deployment details."));
    });
    return () => controller.abort();
  }, [endpoint]);

  async function change(remove: boolean) {
    if (!site || busy || (!remove && !prepared.bundle)) return;
    if (remove && !window.confirm("Unpublish this site? Its link will stop working. Your Studio files will stay saved.")) return;
    setError("");
    setNotice("");
    onBusy(true);
    try {
      const { data } = remove ? await api.delete<Site>(endpoint) : await api.post<Site>(endpoint, {
        revision: saved.revision, source_id: saved.source_id, bundle: prepared.bundle,
      });
      setSite(data);
      setNotice(remove ? "Site unpublished. The old link has been revoked." :
        link ? "Site updated. The link is unchanged." : "Your site is live.");
    } catch (err) {
      setError(isAxiosError(err) && err.response?.status === 422 ?
        "Check for credentials, private file paths or unsupported code. The compiled frontend must fit within 2 MB." :
        apiError(err, "Could not confirm the change. Reopen Deploy to check the current status."));
    } finally {
      onBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Link copied.");
    } catch {
      setNotice("Select the site link and copy it manually.");
    }
  }

  return (
    <div className="tool-stack">
      {!site && !error && <p role="status">Checking site…</p>}
      {notice && <p className="tool-notice" role="status">{notice}</p>}
      {site && <>
        {link && (
          <div className="site-link">
            <h3><LuGlobe /> Live · v{site.revision} {site.published_at && <small>{localTime(site.published_at)}</small>}</h3>
            <input aria-label="Site link" readOnly value={link} onFocus={event => event.target.select()} />
            <div className="site-actions">
              <button className="btn secondary" onClick={copyLink} disabled={busy}><LuCopy /> Copy link</button>
              <a className="btn secondary" href={link} target="_blank" rel="noopener noreferrer">Open site <LuArrowUpRight /></a>
            </div>
          </div>
        )}
        <h3>{link ? "Update this link" : "Share your live preview"}</h3>
        <p>CodeForge hosts the frontend for free. Anyone with the link can view its code. Remove secrets before publishing.</p>
        <p>Server code and external requests are disabled. Saved changes stay private until you deploy again.</p>
        {prepared.bundle ? (
          <details className="site-files">
            <summary>v{saved.revision} · {prepared.entry}</summary>
            <ul>
              {[...new Set([prepared.entry, ...prepared.bundle.modules.map(m => m.path)])]
                .map(path => <li key={path}>{path}</li>)}
            </ul>
          </details>
        ) : <p className="tool-warning">{prepared.error}</p>}
        <div className="site-actions">
          {link && <button disabled={busy} className="site-remove" onClick={() => change(true)}>Unpublish</button>}
          <button className="btn primary" disabled={busy || !prepared.bundle} onClick={() => change(false)}>
            <LuRocket /> {busy ? "Working…" : link ? "Update site" : "Deploy site"}
          </button>
        </div>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
