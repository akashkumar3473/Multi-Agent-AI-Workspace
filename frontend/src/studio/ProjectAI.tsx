import { useEffect, useMemo, useRef, useState } from "react";
import { isAxiosError } from "axios";
import {
  LuArrowUpRight, LuCheck, LuChevronDown, LuCircleAlert, LuFileCode, LuFiles, LuFlaskConical,
  LuMessagesSquare, LuPencilLine, LuPlay, LuScanSearch, LuSparkles, LuWrench, LuX,
} from "react-icons/lu";
import { apiError } from "../services/api";
import Markdown from "../components/Markdown";
import { FileDiff } from "./EditReview";
import type { PreviewFile } from "./preview";
import { runProjectTests, type TestStep } from "./projectTests";
import {
  askProject, limits, projectContext, type Action, type Diagnostic, type Message, type ProjectResult,
} from "./projectIntelligence";
import "./projectAI.css";

export interface ProjectMemory {
  chat?: { files: PreviewFile[]; selection: string[]; messages: Message[] };
  plan?: { page: string; steps: TestStep[]; pinned: boolean };
}

interface Props {
  files: PreviewFile[];
  active: string;
  title: string;
  url: string;
  issue?: Diagnostic;
  memory: ProjectMemory;
  setMemory: (memory: ProjectMemory) => void;
  remaining?: number | null;
  refreshQuota: () => void;
  onApply: (next: PreviewFile[], changes: PreviewFile[]) => void;
  onOpen: (path: string, line: number) => void;
  onClose: () => void;
}

const modes = {
  chat: { label: "Chat", icon: LuMessagesSquare, button: "Send message",
    heading: "Ask about your project", prompt: "How do these files work together?" },
  edit: { label: "Edit", icon: LuPencilLine, button: "Propose changes",
    heading: "Edit across files", prompt: "Add a theme switch and update the styles…" },
  fix: { label: "Fix", icon: LuWrench, button: "Propose fix",
    heading: "Fix a project issue", prompt: "Describe what went wrong and what you expected…" },
  tests: { label: "Tests", icon: LuFlaskConical, button: "Generate and run",
    heading: "Test the browser preview", prompt: "What should happen when a user clicks a button? (optional)" },
  review: { label: "Review", icon: LuScanSearch, button: "Review code",
    heading: "Review the selected files", prompt: "Focus on specific risks or leave blank for a general review…" },
};

const descriptions = {
  chat: "Ask how a feature works, trace a dependency or plan your next change.",
  edit: "Review a single proposal for up to six files. Studio checks the preview before you can apply changes.",
  fix: "Select the files involved in the error. Studio checks the combined fix and can retry once.",
  tests: "Run startup checks locally or ask AI to generate button clicks and page assertions. Tests use a fresh, isolated preview.",
  review: "Get findings grouped by severity and linked to the affected files. Choose a finding to prepare a fix.",
};

function Proposal({ result, files, fixing, onApply, onDiscard }: {
  result: ProjectResult; files: PreviewFile[]; fixing: boolean;
  onApply: Props["onApply"]; onDiscard: () => void;
}) {
  const [index, setIndex] = useState(0);
  const selected = result.changes[index];
  const original = files.find(file => file.path === selected.path);
  return (
    <div className="pa-proposal">
      <div className="pa-files" role="group" aria-label="Changed files">
        {result.changes.map((file, i) => (
          <button key={file.path} aria-pressed={i === index} onClick={() => setIndex(i)}>
            <LuFileCode /> {file.path} {!files.some(old => old.path === file.path) && <small>New</small>}
          </button>
        ))}
      </div>
      <FileDiff fixing={fixing} before={original?.content ?? ""} after={selected.content} />
      <div className="pa-actions">
        <small>{result.changes.length === 1 ? "Apply one file" : "Apply all " + result.changes.length + " files"} to the editor. Save separately.</small>
        <button className="btn secondary" onClick={onDiscard}>Discard changes</button>
        <button className="btn primary" onClick={() => onApply(result.proposal!, result.changes)}>
          <LuCheck /> Apply changes
        </button>
      </div>
    </div>
  );
}

export default function ProjectAI({
  files, active, title, issue, url, memory, setMemory, remaining, refreshQuota, onApply, onOpen, onClose,
}: Props) {
  const [action, setAction] = useState<Action>(issue ? "fix" : "chat");
  const [diagnostic, setDiagnostic] = useState(issue);
  const context = useMemo(() => projectContext(files, active, issue?.path ?? active), [files, active, issue]);
  const previous = memory.chat?.files === files && !issue ? memory.chat : undefined;
  const [paths, setPaths] = useState(previous?.selection ?? context.selected);
  const [messages, setMessages] = useState<Message[]>(previous?.messages ?? []);
  const [instruction, setInstruction] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ProjectResult>();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const spec = modes[action];
  const selected = context.list.filter(item => paths.includes(item.file.path));
  const length = selected.reduce((sum, item) => sum + item.length, 0);
  const proposal = !!result?.proposal;
  const locked = !!status || proposal;
  const focusMissing = action === "fix" && diagnostic && !paths.includes(diagnostic.path);
  const needsText = action === "edit" || action === "chat" || (action === "fix" && !diagnostic);
  const canAsk = !locked && remaining !== 0 && paths.length && !focusMissing && (!needsText || instruction.trim());
  const page = /\.html?$/i.test(active) ? active : "";
  const plan = memory.plan?.page === page ? memory.plan : undefined;
  const steps = result?.tests.length ? result.tests : action === "tests" ? plan?.steps : undefined;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => { pending.current?.abort(); element.close(); };
  }, []);
  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, action]);

  function switchMode(next: Action) {
    if (locked) return;
    setAction(next);
    setInstruction("");
    setError("");
    setResult(undefined);
  }

  function changeSelection(next: string[]) {
    setPaths(next);
    setMessages([]);
    setMemory({ ...memory, chat: undefined });
    setResult(undefined);
    setError("");
  }

  async function run(local = false) {
    if (locked || pending.current || (!local && !canAsk)) return;
    const controller = new AbortController();
    pending.current = controller;
    const signal = controller.signal;
    setStatus(local ? "Checking the preview…" : "Waiting for a free model…");
    setError("");
    setResult(undefined);
    try {
      if (local) {
        const tests = plan?.steps ?? [];
        const check = await runProjectTests(files, active, tests, signal);
        if (!signal.aborted) setResult({ message: "", tests, changes: [], findings: [], check });
        return;
      }
      const data = await askProject({
        url, action, files, page: active, selected: selected.map(item => item.file),
        instruction, history: messages, signal, progress: setStatus,
        issue: action === "fix" ? diagnostic : undefined, suite: plan?.pinned ? plan.steps : [],
      });
      if (signal.aborted) return;
      if (action === "chat") {
        const next: Message[] = [...messages.slice(-18), { role: "user", content: instruction.trim() },
          { role: "assistant", content: data.message }];
        setMessages(next);
        setMemory({ ...memory, chat: { files, selection: paths, messages: next } });
        setInstruction("");
      } else {
        setResult(data);
        if (action === "tests") setMemory({ ...memory, plan: { page, steps: data.tests, pinned: false } });
      }
    } catch (err) {
      if (!signal.aborted) {
        setError(isAxiosError(err) ? err.response?.status === 422
          ? "Check your selection for credentials or oversized files. Remove secrets before requesting AI help."
          : apiError(err, "The request failed. Your files are unchanged.")
          : err instanceof Error ? err.message : "Checks could not finish. Your files are unchanged.");
      }
    } finally {
      pending.current = null;
      setStatus("");
      if (!local) refreshQuota();
    }
  }

  return (
    <dialog className="pa-dialog" aria-labelledby="pa-title" ref={dialog}
      onCancel={event => { event.preventDefault(); if (status) pending.current?.abort(); else onClose(); }}>
      <div className="pa-header">
        <div><LuSparkles /><h2 id="pa-title">Project AI</h2><span>{title}</span></div>
        {remaining != null && <small>{remaining} requests left today</small>}
        <button aria-label="Close Project AI" className="icon-btn" disabled={!!status} onClick={onClose}><LuX /></button>
      </div>
      <div className="pa-body">
        <details className="pa-context" open={window.matchMedia("(min-width: 701px)").matches}>
          <summary><LuFiles /> Project files <span>{paths.length} selected</span><LuChevronDown /></summary>
          <div className="pa-context-inner">
            <p>Only checked files go to AI. Check for secrets before sending.</p>
            <div className="pa-file-list">
              {context.list.map(({ file, length: chars }) => {
                const checked = paths.includes(file.path);
                const capped = paths.length >= limits.files || length + chars > limits.size;
                return (
                  <label key={file.path}>
                    <input type="checkbox" aria-label={file.path} checked={checked} disabled={locked || (!checked && capped)}
                      onChange={() => changeSelection(checked ? paths.filter(p => p !== file.path) : [...paths, file.path])} />
                    <span>{file.path}{context.related.has(file.path) && <small>{file.path === (issue?.path ?? active) ? "In focus" : "Preview dependency"}</small>}</span>
                  </label>
                );
              })}
            </div>
            <div className="pa-budget">
              <progress max={limits.size} value={length} aria-label="Selected characters" />
              <small>{length.toLocaleString()} / 60,000 characters · {paths.length} / 12 files</small>
              <button disabled={locked} onClick={() => changeSelection(paths.length ? [] : context.selected)}>
                {paths.length ? "Clear selection" : "Select suggested files"}
              </button>
              {context.list.length < files.length && <p>Private, unsupported or oversized files are excluded.</p>}
            </div>
          </div>
        </details>
        <div className="pa-content">
          <div className="pa-tabs" role="group" aria-label="Project AI tools">
            {(Object.keys(modes) as Action[]).map(key => {
              const { label, icon: Icon } = modes[key];
              return <button key={key} aria-pressed={action === key} disabled={locked}
                onClick={() => switchMode(key)}><Icon />{label}</button>;
            })}
          </div>
          <div className="pa-main">
            <h3>{proposal ? "Review changes" : spec.heading}</h3>
            {!proposal && !(action === "chat" && messages.length) && <p>{descriptions[action]}</p>}
            {action === "chat" && !!messages.length && <>
              <div ref={transcript} className="pa-transcript" role="log" aria-label="Project conversation">
                {messages.map((msg, i) => <div className={"pa-" + msg.role} key={i}>
                  <strong>{msg.role === "user" ? "You" : "Project AI"}</strong>
                  {msg.role === "assistant" ? <Markdown>{msg.content}</Markdown> : <p>{msg.content}</p>}
                </div>)}
              </div>
              <button className="pa-link" disabled={locked} onClick={() => changeSelection(paths)}>Clear chat</button>
            </>}
            {action === "fix" && diagnostic && !proposal && <div className="pa-issue">
              <strong>{diagnostic.path}</strong>
              <p>{diagnostic.message}</p>
              <button className="pa-link" disabled={locked} onClick={() => setDiagnostic(undefined)}>Remove issue</button>
            </div>}
            {result?.check && <div role="status" className={result.check.passed ? "pa-passed" : "pa-error"}>
              {result.check.passed ? <LuCheck /> : <LuCircleAlert />}
              <span><strong>{result.check.passed ? "Checks passed" : "Checks failed"}{result.retried && " on retry"}</strong>
                {result.check.passed ? " · Preview startup" + (result.check.completed ? " and " + result.check.completed + " steps" : "")
                  : " · " + result.check.message}</span>
            </div>}
            {result?.message && <Markdown>{result.message}</Markdown>}
            {result?.findings.map((finding, i) => (
              <article className="pa-finding" key={i}>
                <div><strong data-level={finding.severity}>{finding.severity}</strong>
                  <button className="pa-link" onClick={() => onOpen(finding.path, finding.line)}>{finding.path} · line {finding.line} <LuArrowUpRight /></button>
                </div>
                <p>{finding.message}</p>
                <button className="pa-link" onClick={() => {
                  switchMode("fix");
                  setDiagnostic({ path: finding.path, message: ("Line " + finding.line + " · " + finding.message).slice(0, 1000) });
                }}>Prepare fix</button>
              </article>
            ))}
            {!!steps?.length && <div className="pa-steps">
              <strong>Browser checks</strong>
              <ol>{steps.map((step, i) => <li key={i}>{step.action} <code>{step.selector}</code>
                {step.text && <> contains “{step.text}”</>}</li>)}</ol>
              {action === "tests" && plan && <>
                <label><input type="checkbox" checked={plan.pinned} disabled={locked} onChange={e =>
                  setMemory({ ...memory, plan: { ...plan, pinned: e.target.checked } })} /> Require these steps for future proposals</label>
                <button className="pa-link" disabled={locked} onClick={() => {
                  setMemory({ ...memory, plan: undefined }); setResult(undefined);
                }}>Clear tests</button>
              </>}
            </div>}
            {result?.proposal && <Proposal files={files} result={result} fixing={action === "fix"} onApply={onApply}
              onDiscard={() => { setResult(undefined); setError(""); }} />}
            {error && <p className="pa-error" role="alert">{error}</p>}
            {!proposal && <form onSubmit={event => { event.preventDefault(); void run(); }}>
              <textarea rows={3} value={instruction} disabled={locked} aria-label="Project instructions" maxLength={4000}
                placeholder={spec.prompt} onChange={e => setInstruction(e.target.value)} />
              <small>{focusMissing ? "Select the affected file before requesting a fix." :
                !paths.length ? "Choose at least one eligible file for AI." :
                remaining === 0 ? "AI quota used. Local checks are still available." :
                action === "chat" ? "Free models · Includes up to six recent messages. Changing files clears chat." :
                action === "review" ? "Free models · Review does not edit files." :
                action === "tests" ? "Run checks uses no AI quota. Generated steps stay in this session." :
                "Free models · One validation retry if needed. Each request counts toward your quota."}</small>
              <div className="pa-actions">
                {status ? <>
                  <span role="status">{status}</span>
                  <button className="btn secondary" type="button" onClick={() => pending.current?.abort()}>Cancel</button>
                </> : <>
                  {action === "tests" && <button type="button" className="btn secondary" onClick={() => void run(true)}>
                    <LuPlay /> Run checks
                  </button>}
                  <button className="btn primary" type="submit" disabled={!canAsk}><LuSparkles />{spec.button}</button>
                </>}
              </div>
            </form>}
          </div>
        </div>
      </div>
    </dialog>
  );
}
