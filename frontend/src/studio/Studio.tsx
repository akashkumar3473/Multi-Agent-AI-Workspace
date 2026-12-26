import { lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { isAxiosError } from "axios";
import {
  LuArrowLeft, LuCheck, LuCodeXml, LuColumns2, LuDownload, LuEye, LuFiles,
  LuChevronDown, LuChevronUp, LuFileCode, LuRefreshCw, LuSave, LuSparkles, LuX,
} from "react-icons/lu";
import { Mark } from "../components/Brand";
import api, { apiError } from "../services/api";
import { useQuota } from "../services/quota";
import FileExplorer from "./FileExplorer";
import StudioTools from "./StudioTools";
import { OpenFiles, SplitHandle } from "./StudioPanes";
import AIRollback, { type Batch } from "./AIRollback";
import type { Diagnostic } from "./projectIntelligence";
import type { ProjectMemory } from "./ProjectAI";
import "./studio.css";

const CodeEditor = lazy(() => import("./CodeEditor"));
const EditReview = lazy(() => import("./EditReview"));
const LivePreview = lazy(() => import("./LivePreview"));
const ProjectAI = lazy(() => import("./ProjectAI"));

type SourceFile = { path: string; content: string };
export interface Snapshot {
  title: string;
  revision: number;
  source_id: number | null;
  latest_id: number | null;
  files: SourceFile[];
}

const starter = {
  path: "index.html",
  content: `<!doctype html>
<html lang="en">
  <head>
    <title>My first page</title>
    <style>
      body {
        font: 18px system-ui;
        background: #f1f6ef;
        color: #164936;
        padding: 10%;
      }
      button {
        font: inherit;
        background: #164936;
        color: white;
        padding: 12px 20px;
        border: none;
        border-radius: 10px;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <h1>Welcome to my page</h1>
    <p>Edit this file to see your changes here.</p>
    <button>Say hello</button>
    <script>
      const button = document.querySelector("button");
      button.onclick = () => button.textContent = "Hello!";
    </script>
  </body>
</html>
`,
};

function entry(files: SourceFile[]) {
  return files.find(file => /(^|\/)App\.[jt]sx?$/i.test(file.path))?.path
    ?? files.find(file => /(^|\/)index\.html?$/i.test(file.path))?.path
    ?? files[0]?.path ?? "";
}

function goBack() {
  window.location.assign("/dashboard");
}

export default function Studio({ id }: { id: number }) {
  const url = "/studio/" + id;
  const [project, setProject] = useState<Snapshot>();
  const [failure, setFailure] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api.get<Snapshot>(url, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setProject(data);
    }).catch(error => {
      if (!controller.signal.aborted) setFailure(apiError(error, "Could not open this project."));
    });
    return () => controller.abort();
  }, [url]);

  if (project) return <Workspace initial={project} url={url} />;
  if (!failure) return <main className="page-loading" role="status">Opening studio…</main>;
  return (
    <main className="studio-empty">
      <Mark /><p role="alert">{failure}</p>
      <button className="btn primary" onClick={() => window.location.reload()}>Try again</button>
      <button className="btn secondary" onClick={goBack}>Back to projects</button>
    </main>
  );
}

const views = [
  ["files", "Files", LuFiles],
  ["code", "Code", LuCodeXml],
  ["split", "Split", LuColumns2],
  ["preview", "Preview", LuEye],
] as const;

const narrowScreen = matchMedia("(max-width: 900px)");
const paneMinimums = { editor: 290, preview: 285 };
function watchWidth(notify: () => void) {
  narrowScreen.addEventListener("change", notify);
  return () => narrowScreen.removeEventListener("change", notify);
}

function Workspace({ initial, url }: { initial: Snapshot; url: string }) {
  const [saved, setSaved] = useState(initial);
  const [files, setFiles] = useState(initial.files);
  const [sourceId, setSourceId] = useState(initial.source_id);
  const [active, setActive] = useState(() => entry(initial.files));
  const [tabs, setTabs] = useState(() => active ? [active] : []);
  const [collapsed, setCollapsed] = useState(false);
  const [split, setSplit] = useState(50);
  const [aiHidden, setAiHidden] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [view, setView] = useState<typeof views[number][0]>("split");
  const narrow = useSyncExternalStore(watchWidth, () => narrowScreen.matches);
  const layout = narrow && view === "split" ? "code" : !narrow && view === "files" ? "split" : view;
  const [busy, setBusy] = useState("");
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const [prompt, setPrompt] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [projectAI, setProjectAI] = useState<{ issue?: Diagnostic }>();
  const [jump, setJump] = useState<{ line: number }>();
  const [memory, setMemory] = useState<ProjectMemory>({});
  const [batches, setBatches] = useState<Batch[]>([]);
  const [fix, setFix] = useState<{ path: string; content: string; page: string; retried: boolean }>();
  const [fixStatus, setFixStatus] = useState("");
  const pendingFix = useRef<AbortController | null>(null);
  useEffect(() => () => {
    pendingFix.current?.abort();
    pendingFix.current = null;
  }, []);
  const proposed = fix?.content ?? suggestion;
  const previewFiles = useMemo(() => !fix ? files : files.map(file =>
    file.path === fix.path ? { path: fix.path, content: fix.content } : file), [files, fix]);
  const { quota, exhausted, refreshQuota } = useQuota(false);
  const selected = files.find(file => file.path === active);
  const locked = !!(busy || proposed || projectAI);
  const dirty = sourceId !== saved.source_id || files.length !== saved.files.length ||
    files.some(({ path, content }, i) => path !== saved.files[i].path || content !== saved.files[i].content);
  const newer = saved.latest_id !== null && saved.latest_id !== sourceId;
  const tooLong = selected && selected.content.length > 40000 && Array.from(selected.content).length > 40000;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function select(path: string) {
    setJump(undefined);
    if (path !== active) setPrompt("");
    setActive(path);
    if (path) setTabs(current => current.includes(path) ? current : [...current, path]);
    if (view === "files") setView("code");
  }

  function closeTab(path: string) {
    const index = tabs.indexOf(path);
    const next = tabs.filter(item => item !== path);
    if (locked || !next.length) return;
    setTabs(next);
    if (active === path) select(next[Math.min(index, next.length - 1)]);
  }

  function updateFiles(next: SourceFile[], path?: string) {
    setTabs(current => current.filter(tab => next.some(file => file.path === tab)));
    setFiles(next);
    if (path !== undefined) select(path);
  }

  function edit(content: string) {
    setFiles(current => current.map(file => file.path === active ? { path: active, content } : file));
  }

  function openIssue(path: string) {
    if (locked) return;
    select(path);
    setView(narrow ? "code" : "split");
  }

  async function requestFix(path: string, diagnostic: string, buttonId?: string) {
    const file = files.find(item => item.path === path);
    if (!file || locked || pendingFix.current || conflict || exhausted || !diagnostic.trim()) return;
    const controller = new AbortController();
    pendingFix.current = controller;
    setError("");
    setBusy("fix");
    setFixStatus("Requesting a fix from a free model…");
    try {
      const { validatedFix } = await import("./validateFix");
      const result = await validatedFix({
        endpoint: url + "/fix", files, file, diagnostic, page: active, buttonId,
        signal: controller.signal, progress: setFixStatus,
      });
      if (controller.signal.aborted) return;
      if (result.content === undefined) {
        setError(result.error);
        return;
      }
      select(path);
      setFix({ path, content: result.content, page: active, retried: result.attempt > 1 });
      setView(narrowScreen.matches ? "preview" : "split");
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(isAxiosError(err) && err.response?.status === 422
        ? "Check the file and error for credentials. AI fixes support frontend files up to 40,000 characters."
        : apiError(err, "Could not complete the AI fix check. Your files are unchanged."));
    } finally {
      if (pendingFix.current === controller) {
        pendingFix.current = null;
        refreshQuota();
        setBusy("");
        setFixStatus("");
      }
    }
  }

  function finishReview(accept: boolean) {
    if (accept) {
      edit(proposed);
      setPrompt("");
    }
    setFix(undefined);
    setSuggestion("");
  }

  function replaceBatch(next: SourceFile[]) {
    setJump(undefined);
    updateFiles(next);
    if (!next.some(file => file.path === active)) select(entry(next));
    setGeneration(value => value + 1);
    setPrompt("");
    setError("");
  }

  function applyProject(next: SourceFile[], changes: SourceFile[]) {
    const batch = changes.map(({ path, content }) => ({
      path, before: files.find(file => file.path === path)?.content, after: content,
    }));
    setBatches(previous => [...previous.slice(-9), batch]);
    replaceBatch(next);
    setProjectAI(undefined);
  }

  async function save() {
    if (locked || !dirty || conflict) return;
    if (files.some(file => file.content.includes("\0"))) {
      setError("Remove null characters before saving. Studio supports text files only.");
      return;
    }
    const sizes = files.map(file => Array.from(file.content).length);
    if (sizes.some(size => size > 200000) || sizes.reduce((a, b) => a + b, 0) > 1000000) {
      setError("Save up to 200,000 characters per file and 1 million per project.");
      return;
    }
    setBusy("save");
    setError("");
    try {
      const { data } = await api.post<Snapshot>(url + "/save", {
        files, revision: saved.revision, source_id: sourceId,
      });
      setSaved(data);
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 409) setConflict(true);
      else setError(apiError(err, "Could not save. Your edits are still open."));
    } finally {
      setBusy("");
    }
  }

  const shortcutSave = useEffectEvent(save);
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!document.querySelector("dialog[open]")) void shortcutSave();
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);

  function openSnapshot(data: Snapshot, generated = false) {
    setJump(undefined);
    setMemory({});
    setBatches([]);
    setSaved(generated ? { ...saved, latest_id: data.latest_id } : data);
    setFiles(data.files);
    setSourceId(data.source_id);
    setActive(entry(data.files));
    setTabs(data.files.length ? [entry(data.files)] : []);
    setGeneration(value => value + 1);
    setPrompt("");
    setConflict(false);
    setError("");
  }

  async function replaceFiles(generated: boolean) {
    const warning = generated
      ? "Replace the open files with the latest Coding Agent output? Unsaved edits will be lost. Choose Save all to keep the imported version."
      : "Discard your local changes and open the latest saved files?";
    if (!window.confirm(warning)) return;
    setBusy("load");
    setError("");
    try {
      const { data } = await api.get<Snapshot>(url + (generated ? "/generated" : ""));
      if (generated && data.revision !== saved.revision) {
        setConflict(true);
        return;
      }
      if (generated && !data.files.length) {
        setError("No compatible files found. You can still read the original in Agent outputs.");
        return;
      }
      openSnapshot(data, generated);
    } catch (err) {
      setError(apiError(err, "Could not load files. Your open files are unchanged."));
    } finally {
      setBusy("");
    }
  }

  async function download() {
    setError("");
    try {
      const { data } = await api.get<Blob>(url + "/download", { responseType: "blob" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(data);
      link.download = "project-" + url.split("/").pop() + "-source.zip";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch (err) {
      setError(apiError(err, "Could not download the source files."));
    }
  }

  async function suggest() {
    if (!selected || locked || !prompt.trim() || tooLong || exhausted) return;
    setError("");
    setBusy("ai");
    try {
      const { data } = await api.post<{ content: string }>(url + "/suggest", {
        ...selected, instruction: prompt.trim(),
      });
      if (data.content === selected.content) setError("The AI returned the original file. Try a more specific request.");
      else setSuggestion(data.content);
    } catch (err) {
      setError(apiError(err, "Could not generate an edit. Your code is unchanged."));
    } finally {
      refreshQuota();
      setBusy("");
    }
  }

  const status = busy === "save" ? "Saving…" : busy === "load" ? "Loading…"
    : dirty ? "Unsaved changes" : saved.revision ? "All changes saved" : files.length ? "Generated files" : "No files yet";

  const navigation = (
    <nav aria-label="Studio layout" className="studio-layout">
      {views.filter(([key]) => narrow ? key !== "split" : key !== "files").map(([key, label, Icon]) => (
        <button key={key} className={"studio-tab-" + key} onClick={() => setView(key)}
          aria-pressed={layout === key}>
          <Icon aria-hidden />{label}
        </button>
      ))}
      {narrow && <button className="studio-tab-ai" aria-label="Project AI" disabled={locked || conflict}
        onClick={() => setProjectAI({})}><LuSparkles aria-hidden /> Project AI</button>}
    </nav>
  );
  return (
    <main className="studio" data-view={layout} data-collapsed={collapsed && !narrow}>
      <header className="studio-head">
        <div className="studio-project">
          <button className="icon-btn" aria-label="Back to projects" title="Back to projects" onClick={goBack}>
            <LuArrowLeft />
          </button>
          <Mark size={34} />
          <div>
            <h1 title={saved.title}>{saved.title}</h1>
            <span role="status" className={dirty ? "studio-dirty" : ""}>
              {!dirty && !!saved.revision && !busy && <LuCheck />}{status}
            </span>
          </div>
        </div>
        {!narrow && navigation}
        <div className="studio-actions">
          {!newer && saved.latest_id !== null && (saved.revision > 0 || dirty) && (
            <button className="icon-btn" aria-label="Load generated files" title="Load generated files"
              disabled={locked || conflict} onClick={() => replaceFiles(true)}><LuRefreshCw /></button>
          )}
          <button className="btn secondary" disabled={dirty || !files.length || conflict || !!busy}
            aria-label="Download ZIP" title={dirty ? "Save all files before downloading" : "Download ZIP"}
            onClick={download}><LuDownload /><span>Download ZIP</span></button>
          <button className="btn primary" disabled={locked || !dirty || conflict}
            title="Save all (Ctrl or ⌘ + S)" onClick={save}><LuSave /> Save all</button>
        </div>
      </header>
      <StudioTools url={url} saved={saved} active={active} onRestored={openSnapshot}
        locked={locked} dirty={dirty} conflict={conflict}
        collapsed={collapsed} onToggleTree={narrow || layout === "preview" ? undefined : () => setCollapsed(!collapsed)}
        onProject={narrow ? undefined : () => setProjectAI({})} />
      {projectAI && (
        <Suspense fallback={<div className="studio-banner" role="status">Opening Project AI…</div>}>
          <ProjectAI {...projectAI} files={files} active={active} title={saved.title}
            url={url} memory={memory} setMemory={setMemory}
            remaining={quota?.remaining} refreshQuota={refreshQuota}
            onClose={() => setProjectAI(undefined)} onApply={applyProject}
            onOpen={(path, line) => {
              setProjectAI(undefined);
              select(path);
              setJump({ line });
              setView(narrow ? "code" : "split");
            }} />
        </Suspense>
      )}
      {!!batches.length && <AIRollback batch={batches[batches.length - 1]} files={files}
        disabled={locked || conflict} onDismiss={() => setBatches([])} onRestore={next => {
          replaceBatch(next);
          setBatches(previous => previous.slice(0, -1));
        }} />}
      {fixStatus && (
        <div className="studio-banner fix-banner" role="status">
          <span>{fixStatus}</span>
          <button onClick={() => pendingFix.current?.abort()}>Cancel check</button>
        </div>
      )}
      {fix && (
        <div className="studio-banner fix-banner" role="status">
          <span>Preview checks passed{fix.retried ? " on retry" : ""} for <strong>{fix.path}</strong>. Review before saving.</span>
          {layout !== "split" && <button onClick={() => setView(layout === "code" ? "preview" : "code")}>
            {layout === "code" ? "Preview fix" : "Review fix"}
          </button>}
          {layout === "preview" && <>
            <button onClick={() => finishReview(false)}>Discard fix</button>
            <button onClick={() => finishReview(true)}>Keep fix</button>
          </>}
        </div>
      )}
      {conflict ? (
        <div className="studio-banner" role="alert">
          Files changed in another tab. Copy your edits before reloading.
          <button disabled={locked} onClick={() => replaceFiles(false)}>Reload saved</button>
        </div>
      ) : newer && (
        <div className="studio-banner" role="status">
          New Coding Agent files are available.
          <button disabled={locked} onClick={() => replaceFiles(true)}>Load generated files</button>
        </div>
      )}
      {error && (
        <div className="studio-banner studio-error" role="alert">
          {error}
          <button className="icon-btn" aria-label="Dismiss error" onClick={() => setError("")}><LuX /></button>
        </div>
      )}
      <div className="studio-grid" style={layout === "split" ? {
        gridTemplateColumns: (collapsed ? "" : "var(--tree-width) ") +
          `minmax(${paneMinimums.editor}px, ${split}fr) 9px minmax(${paneMinimums.preview}px, ${100 - split}fr)`,
      } : undefined}>
        <FileExplorer files={files} saved={saved.files} disabled={locked} activePath={active}
          onSelect={select} onChange={updateFiles} />
        <section className="studio-editor" aria-label="Code editor" id="studio-editor-pane">
          {selected ? (
            <>
              <OpenFiles files={files} active={active} tabs={tabs} saved={saved.files} locked={locked}
                select={select} close={closeTab} />
              <Suspense fallback={<div className="studio-path" role="status">Loading editor…</div>}>
                <CodeEditor key={generation + ":" + active} {...selected} locked={locked}
                  onEdit={edit} reviewing={!!proposed} jump={jump} />
              </Suspense>
              {proposed ? (
                <Suspense fallback={<div className="studio-path" role="status">Comparing changes…</div>}>
                  <EditReview before={selected.content} after={proposed} fixing={!!fix}
                    onDiscard={() => finishReview(false)} onApply={() => finishReview(true)} />
                </Suspense>
              ) : (
                <form className="studio-ai" onSubmit={event => { event.preventDefault(); void suggest(); }}>
                  <button type="button" className="ai-edit-toggle"
                    onClick={() => setAiHidden(!aiHidden)} aria-expanded={!aiHidden}
                    aria-label={aiHidden ? "Show AI edit" : "Hide AI edit"}>
                    <LuSparkles /> AI edit
                    {quota?.remaining != null && <span>{quota.remaining} requests left today</span>}
                    {aiHidden ? <LuChevronUp /> : <LuChevronDown />}
                  </button>
                  {!aiHidden && <>
                  <textarea id="studio-prompt" rows={2} maxLength={4000} aria-label="AI edit instructions"
                    value={prompt} disabled={locked || tooLong || exhausted}
                    onChange={event => setPrompt(event.target.value)}
                    placeholder="Describe a change to this file…" />
                  <div>
                    <small>{tooLong ? "AI edits support up to 40,000 characters." : exhausted
                      ? "Requests reset at midnight UTC." : "Sends this file to AI. Leave out secrets."}</small>
                    <button className="btn primary" type="submit" disabled={locked || tooLong || exhausted || !prompt.trim()}>
                      {busy === "ai" ? "Thinking…" : "Suggest edit"}
                    </button>
                  </div>
                  </>}
                </form>
              )}
            </>
          ) : (
            <div className="studio-empty">
              <LuFileCode />
              <h2>Start with a file</h2>
              <p>Create a file in Files or try a starter page. Run the project workflow to generate code from your description.</p>
              <button className="btn primary" disabled={locked}
                onClick={() => { setFiles([starter]); select(starter.path); }}>Add starter page</button>
            </div>
          )}
        </section>
        {layout === "split" && <SplitHandle percent={split} setPercent={setSplit} minimums={paneMinimums} />}
        <section className="studio-output" aria-label="Project preview">
          {(layout === "split" || layout === "preview") && (
            <Suspense fallback={<div className="studio-empty" role="status">Loading preview…</div>}>
              <LivePreview files={previewFiles} activePath={fix?.page ?? active} exhausted={exhausted}
                locked={locked || conflict} fixing={busy === "fix"} onOpen={openIssue} onFix={requestFix}
                onProjectFix={(path, message, buttonId) => setProjectAI({ issue: { path, message, buttonId } })} />
            </Suspense>
          )}
        </section>
      </div>
      {narrow && navigation}
    </main>
  );
}
