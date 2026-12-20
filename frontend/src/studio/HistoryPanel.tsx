import { useEffect, useState } from "react";
import { LuArrowLeft, LuChevronRight, LuRotateCcw } from "react-icons/lu";
import api, { apiError, localTime } from "../services/api";
import type { Snapshot } from "./Studio";
import type { ProjectPanel } from "./StudioTools";

interface Version {
  revision: number;
  source_id: number | null;
  file_count: number;
  created_at: string | null;
}

function FileChanges({ saved, target }: { saved: Snapshot; target: Snapshot }) {
  const before = new Map(saved.files.map(file => [file.path, file.content]));
  const after = new Map(target.files.map(file => [file.path, file.content]));
  const paths = [...new Set([...before.keys(), ...after.keys()])]
    .filter(path => before.get(path) !== after.get(path)).sort();
  if (!paths.length) return <p>Both versions have identical files.</p>;
  return (
    <div className="version-changes">
      {paths.map(path => (
        <details key={path}>
          <summary>
            <span>{!after.has(path) ? "Remove" : !before.has(path) ? "Add" : "Change"}</span> {path}
          </summary>
          {before.has(path) && <><strong>Current · v{saved.revision}</strong><pre>{before.get(path)}</pre></>}
          {after.has(path) && <><strong>After restore · v{target.revision}</strong><pre>{after.get(path)}</pre></>}
        </details>
      ))}
    </div>
  );
}

export default function HistoryPanel({ url, saved, warning, busy, onBusy, onRestored }:
  ProjectPanel & { onRestored: (data: Snapshot) => void }) {
  const [versions, setVersions] = useState<Version[]>();
  const [selected, setSelected] = useState<Snapshot>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api.get<Version[]>(url + "/versions", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setVersions(data);
    }).catch(err => {
      if (!controller.signal.aborted) setError(apiError(err, "Could not load version history."));
    });
    return () => controller.abort();
  }, [url]);

  async function review(revision: number) {
    onBusy(true);
    setError("");
    try {
      const { data } = await api.get<Snapshot>(url + "/versions/" + revision);
      setSelected(data);
    } catch (err) {
      setError(apiError(err, "Could not open that version."));
    } finally {
      onBusy(false);
    }
  }

  async function restore() {
    if (!selected || busy || warning) return;
    onBusy(true);
    setError("");
    try {
      const { data } = await api.post<Snapshot>(url + "/save", {
        revision: saved.revision, source_id: selected.source_id, files: selected.files,
      });
      onRestored(data);
    } catch (err) {
      setError(apiError(err, "Could not restore. Check the latest saved version."));
    } finally {
      onBusy(false);
    }
  }

  const stale = versions?.length && (versions[0].revision !== saved.revision || versions[0].source_id !== saved.source_id);
  return (
    <div className="tool-stack">
      {warning && <p className="tool-warning">{warning}</p>}
      {stale ? <p role="alert">This project has changed. Reload Studio to see the latest files.</p> :
        selected ? <>
          <button className="tool-back" disabled={busy} onClick={() => { setSelected(undefined); setError(""); }}>
            <LuArrowLeft /> All versions
          </button>
          <h3>Restore v{selected.revision} as v{saved.revision + 1}</h3>
          <p>Review the changes below. Your current version will stay in history. Published sites stay unchanged.</p>
          <FileChanges saved={saved} target={selected} />
          <button className="btn primary" disabled={busy || !!warning} onClick={restore}>
            <LuRotateCcw />{busy ? "Restoring…" : "Restore version"}
          </button>
        </> : <>
          <p>Save all creates a version. The latest 20 versions stay here for review and restore.</p>
          {!versions && !error && <p role="status">Loading versions…</p>}
          {versions?.length === 0 && <p>No versions yet. Save your first file to get started.</p>}
          {versions?.map(({ revision, file_count, created_at }, index) => (
            <button key={revision} disabled={index === 0 || busy} className="version-row"
              aria-label={index === 0 ? "Current version " + revision : "Review version " + revision}
              onClick={() => review(revision)}>
              <strong>v{revision}</strong>
              <span>{created_at ? localTime(created_at) : revision ? "Earlier save" : "Generated files"}
                <small>{file_count} {file_count === 1 ? "file" : "files"}</small></span>
              {index === 0 ? <span className="tool-tag">Current</span> : <LuChevronRight />}
            </button>
          ))}
        </>}
      {error && <p role="alert" className="form-error">{error}</p>}
    </div>
  );
}
