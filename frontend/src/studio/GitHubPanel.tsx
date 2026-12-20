import { useEffect, useRef, useState } from "react";
import { LuArrowRight, LuCheck, LuExternalLink, LuGitBranch } from "react-icons/lu";
import { blockedFiles, githubError, pushBranch, reviewPush, type PushPlan, type SourceFile } from "./github";
import "./github.css";

interface Props {
  files: SourceFile[];
  title: string;
  revision: number;
  onBusy: (busy: boolean) => void;
}

const newToken = "https://github.com/settings/personal-access-tokens/new?name=CodeForge%20Studio&contents=write&expires_in=7";

export default function GitHubPanel({ files, title, revision, onBusy }: Props) {
  const [repository, setRepository] = useState("");
  const [plan, setPlan] = useState<PushPlan>();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const password = useRef<HTMLInputElement>(null);
  const token = useRef("");
  const pending = useRef<AbortController | null>(null);
  const blocked = blockedFiles(files);

  useEffect(() => () => {
    pending.current?.abort();
    token.current = "";
  }, []);

  function reset() {
    token.current = "";
    setPlan(undefined);
  }

  async function run() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      if (plan) {
        const link = await pushBranch(plan, token.current, controller.signal);
        token.current = "";
        setUrl(link);
      } else if (password.current) {
        token.current = password.current.value.trim();
        password.current.value = "";
        setPlan(await reviewPush(repository, token.current, files, revision, controller.signal));
      }
    } catch (cause) {
      reset();
      setError(githubError(cause) + (plan ? " Check for branch " + plan.branch + " before retrying." : ""));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        onBusy(false);
      }
    }
  }

  if (blocked.length) return (
    <div className="github-panel">
      <p role="alert">These files may contain secrets or restricted paths. Check them and remove sensitive information before publishing.</p>
      <ul className="github-files">{blocked.map(file => <li key={file.path}>{file.path}</li>)}</ul>
    </div>
  );

  if (url && plan) return (
    <div className="github-panel" role="status">
      <h3><LuCheck /> Branch published</h3>
      <p>Published {title} to <strong>{plan.repository.full_name}</strong> on <code>{plan.branch}</code>. The default branch is unchanged.</p>
      <div className="github-actions">
        <a className="btn primary" href={url} target="_blank" rel="noreferrer">View branch <LuExternalLink /></a>
      </div>
    </div>
  );

  if (plan) return (
    <div className="github-panel">
      <div>
        <h3>{plan.repository.full_name}</h3>
        {plan.repository.private
          ? <p>Private repository. Anyone with repository access can see these files.</p>
          : <p className="github-warning">Public repository. Anyone on the internet can see these files.</p>}
      </div>
      <div className="github-target">
        <strong><LuGitBranch /> {plan.branch}</strong>
        <p>New branch from {plan.repository.default_branch} at <code>{plan.parent.slice(0, 7)}</code>. Existing branches stay unchanged.</p>
      </div>
      <div>
        <strong>{title} · {plan.files.length} {plan.files.length === 1 ? "file" : "files"}</strong>
        <ul className="github-files" aria-label="Files to publish" tabIndex={0}>
          {plan.files.map(file => <li key={file.path}>
            <code>{file.path}</code>
            <span className={file.exists ? "github-warning" : ""}>{file.exists ? "Replace" : "New"}</span>
          </li>)}
        </ul>
      </div>
      <p>Other files stay in place. Check for secrets and make sure no paid integrations run on push.</p>
      <div className="github-actions">
        <button type="button" className="btn secondary" disabled={busy} onClick={reset}>Back</button>
        <button type="button" className="btn primary" disabled={busy} onClick={run}>
          <LuGitBranch /> {busy ? "Pushing…" : "Push to new branch"}
        </button>
      </div>
    </div>
  );

  return (
    <form className="github-panel" autoComplete="off" onSubmit={event => { event.preventDefault(); void run(); }}>
      <p>Publish <strong>{title}</strong>{revision ? " (version " + revision + ")" : ""} to a new branch. You’ll review the files first.</p>
      <div>
        <label>GitHub repository
          <input placeholder="owner/repository" value={repository} onChange={e => setRepository(e.target.value)}
            autoCapitalize="none" spellCheck={false} disabled={busy} required />
        </label>
        <p>Use a personal repository you own, without Actions workflows, or <a href="https://github.com/new" target="_blank" rel="noreferrer">create one with a README <LuExternalLink /></a>.</p>
      </div>
      <div>
        <label>GitHub token
          <input type="password" ref={password} autoComplete="off" placeholder="github_pat_…" disabled={busy} required />
        </label>
        <p><a href={newToken} target="_blank" rel="noreferrer">Create a fine-grained token <LuExternalLink /></a>. Select only this repository and grant <strong>Contents</strong> read and write access.</p>
        <p>The token goes directly to GitHub. CodeForge keeps it in memory only for this push.</p>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="github-actions">
        <button type="submit" disabled={busy || !files.length} className="btn primary">
          {busy ? "Checking GitHub…" : "Review push"} <LuArrowRight />
        </button>
      </div>
    </form>
  );
}
