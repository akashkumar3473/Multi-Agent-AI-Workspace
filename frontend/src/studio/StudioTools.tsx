import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { FaGithub } from "react-icons/fa6";
import { LuHistory, LuRocket, LuX } from "react-icons/lu";
import type { Snapshot } from "./Studio";
import "./tools.css";

const HistoryPanel = lazy(() => import("./HistoryPanel"));
const GitHubPanel = lazy(() => import("./GitHubPanel"));
const DeployPanel = lazy(() => import("./DeployPanel"));
const headings = {
  history: "Version history",
  github: "Publish to GitHub",
  deploy: "Deploy site",
};
type Panel = keyof typeof headings;

interface Props {
  url: string;
  saved: Snapshot;
  active: string;
  dirty: boolean;
  conflict: boolean;
  locked: boolean;
  onRestored: (data: Snapshot) => void;
}

export interface ProjectPanel {
  url: string;
  saved: Snapshot;
  warning: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
}

export default function StudioTools({ url, saved, active, dirty, conflict, locked, onRestored }: Props) {
  const [panel, setPanel] = useState<Panel>();
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const warning = conflict ? "Reload the latest saved files to continue."
    : dirty ? "Choose Save all to keep your changes before continuing." : "";
  const props = { url, saved, busy, onBusy: setBusy, warning };

  function open(name: Panel) {
    setPanel(name);
    dialog.current?.showModal();
  }

  useEffect(() => {
    const element = dialog.current;
    return () => element?.close();
  }, []);

  return (
    <>
      <div className="studio-tools" role="group" aria-label="Project tools">
        <button disabled={locked} onClick={() => open("history")} aria-label="Version history">
          <LuHistory /><span><span className="long-label">Version </span>history</span>
          {!!saved.revision && <span className="tool-tag">v{saved.revision}</span>}
        </button>
        <button disabled={locked} onClick={() => open("github")}><FaGithub /> GitHub</button>
        <button disabled={locked} className="tool-deploy" onClick={() => open("deploy")}><LuRocket /> Deploy</button>
      </div>
      <dialog ref={dialog} className="tool-dialog" aria-labelledby="tool-heading"
        onCancel={event => { if (busy) event.preventDefault(); }}
        onClose={() => setPanel(undefined)}>
        {panel && <>
          <header>
            <h2 id="tool-heading">{headings[panel]}</h2>
            <button className="icon-btn" disabled={busy} aria-label="Close dialog"
              onClick={() => dialog.current?.close()}><LuX /></button>
          </header>
          <Suspense fallback={<p role="status">Loading…</p>}>
            {panel === "history" && <HistoryPanel {...props} onRestored={data => {
              onRestored(data);
              dialog.current?.close();
            }} />}
            {panel === "github" && (warning || !saved.files.length ?
              <p role="status">{warning || "Add and save files to publish to GitHub."}</p> :
              <GitHubPanel files={saved.files} title={saved.title} revision={saved.revision} onBusy={setBusy} />)}
            {panel === "deploy" && <DeployPanel {...props} active={active} />}
          </Suspense>
        </>}
      </dialog>
    </>
  );
}
