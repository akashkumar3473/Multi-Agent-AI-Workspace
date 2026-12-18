import { useEffect, useState, type FormEvent } from "react";
import { LuCodeXml, LuDownload, LuFileArchive, LuSend } from "react-icons/lu";
import { canResume, downloadProject, openStudio, workflowError, type Output, type Project } from "../services/projects";
import type { Quota } from "../services/quota";
import api, { apiError } from "../services/api";
import Markdown from "./Markdown";

function Assistant({ id, exhausted, refreshQuota }: {
  id: number;
  exhausted: boolean;
  refreshQuota?: () => void;
}) {
  const [history, setHistory] = useState<{ question: string; answer: string }[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function ask(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || busy || exhausted) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<{ answer: string }>(`/assistant/${id}`, {
        question: question.trim(),
      });
      setHistory((old) => [...old, { question, answer: data.answer }]);
      setQuestion("");
    } catch (cause) {
      setError(apiError(cause, "The assistant is unavailable. Try again later."));
    } finally {
      setBusy(false);
      refreshQuota?.();
    }
  }
  return (
    <section className="assistant">
      <h3>Project assistant</h3>
      {history.map(({ question, answer }, i) => (
        <div key={i}>
          <strong>{question}</strong>
          <Markdown>{answer}</Markdown>
        </div>
      ))}
      <form onSubmit={ask}>
        <textarea
          aria-label="Project question"
          placeholder="Ask about this project…"
          maxLength={12000}
          rows={2}
          disabled={busy}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {exhausted && !error && <p role="status">Daily AI request limit reached.</p>}
        <button className="btn primary" disabled={busy || exhausted || !question.trim()}>
          <LuSend />
          {busy ? "Asking…" : "Ask AI"}
        </button>
      </form>
    </section>
  );
}

export default function ProjectDetails({
  project,
  assistant = false,
  quota,
  refreshQuota,
}: {
  project: Project;
  assistant?: boolean;
  quota?: Quota | null;
  refreshQuota?: () => void;
}) {
  const [outputs, setOutputs] = useState<Output[] | null>(null);
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const failure = workflowError(project, quota);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get<Output[]>(`/outputs/project/${project.id}`, { signal });
        if (!signal.aborted) {
          setOutputs(data.slice().sort((a, b) => b.id - a.id));
          setError("");
        }
      } catch (cause) {
        if (!signal.aborted) setError(apiError(cause, "Could not load outputs."));
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [project.id, project.status, retry]);

  async function download(kind: "report" | "export") {
    if (busy) return;
    setBusy(true);
    setDownloadError("");
    try {
      await downloadProject(project.id, kind);
    } catch {
      setDownloadError("Could not download this file. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="project-details">
      <div className="section-heading">
        <span>
          {project.status} · {project.workflow_step}
        </span>
        <div className="actions">
          <button className="btn studio-entry" onClick={() => openStudio(project.id)}>
            <LuCodeXml aria-hidden />
            Open studio
          </button>
          <button className="btn secondary" disabled={busy} onClick={() => download("report")}>
            <LuDownload />
            Report PDF
          </button>
          <button className="btn secondary" disabled={busy} onClick={() => download("export")}>
            <LuFileArchive />
            Export ZIP
          </button>
        </div>
      </div>
      {failure && <p className="form-error">{failure}</p>}
      {downloadError && (
        <p className="form-error" role="alert">
          {downloadError}
        </p>
      )}
      {assistant && (
        <>
          <p className="description">{project.description}</p>
          <Assistant id={project.id} exhausted={quota?.remaining === 0} refreshQuota={refreshQuota} />
        </>
      )}
      <h3>Agent outputs</h3>
      {canResume(project) && (
        <p>
          Saved steps will be reused when you resume at {project.workflow_step}. New outputs appear
          here once all five steps finish.
        </p>
      )}
      {error ? (
        <p role="alert" className="form-error">
          {error}{" "}
          <button className="btn secondary" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      ) : outputs === null ? (
        <p role="status">Loading outputs…</p>
      ) : outputs.length === 0 && !canResume(project) ? (
        <p>Outputs will appear after a successful workflow.</p>
      ) : (
        outputs.map((item, i) => (
          <details key={item.id} open={i === 0}>
            <summary>{item.agent_name}</summary>
            {!item.output ? (
              <p>This earlier run returned no content.</p>
            ) : item.agent_name === "Coding Agent" ? (
              <pre>{item.output}</pre>
            ) : (
              <Markdown>{item.output}</Markdown>
            )}
          </details>
        ))
      )}
    </div>
  );
}
