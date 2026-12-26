import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import {
  LuArrowUpRight,
  LuAudioLines,
  LuCodeXml,
  LuCalendarDays, LuShoppingBag, LuGamepad2, LuPanelsTopLeft, LuBot, LuBox,
  LuLayoutGrid, LuList, LuSearch, LuEye, LuStar,
  LuGauge,
  LuMic,
  LuPlay,
  LuPlus,
  LuRefreshCw,
  LuSquare,
  LuTrash2,
  LuX,
} from "react-icons/lu";
import ProjectStart from "../components/ProjectStart";
import Sidebar from "../components/Sidebar";
import ExecutionConsole from "../components/ExecutionConsole";
import NotificationCenter from "../components/NotificationCenter";
import { canResume, isRunning, openStudio, useProjects, workflowError, type Project } from "../services/projects";
import type { Quota } from "../services/quota";
import useDictation from "../services/useDictation";
import { apiError, localTime } from "../services/api";
import "./dashboard.css";

const ProjectDetails = lazy(() => import("../components/ProjectDetails"));
const ProjectSnapshot = lazy(() => import("../components/ProjectSnapshot"));
const AnalyticsDashboard = lazy(() => import("../components/AnalyticsDashboard"));

function RequestUsage({ quota, refresh }: { quota?: Quota | null; refresh: () => void }) {
  return (
    <section
      className="request-usage"
      aria-label="Daily AI requests"
      data-exhausted={quota?.remaining === 0}
    >
      {quota?.limit ? <svg className="quota-chart" viewBox="0 0 36 36" aria-hidden>
        <circle cx="18" cy="18" r="14" stroke="var(--line)" />
        <circle cx="18" cy="18" r="14" pathLength="100" stroke="currentColor"
          strokeDasharray={100 * (quota.remaining ?? 0) / quota.limit + " 100"} />
      </svg> : <LuGauge aria-hidden />}
      <div aria-live="polite">
        {quota ? (
          <>
            <strong>
              {quota.limit === null
                ? `${quota.used} AI requests today`
                : `${quota.remaining} of ${quota.limit} AI requests left`}
            </strong>
            <small>
              Resets <time dateTime={quota.resets_at}>{localTime(quota.resets_at)}</time>
            </small>
          </>
        ) : (
          <small>{quota === null ? "AI usage unavailable" : "Checking AI usage…"}</small>
        )}
      </div>
      <button className="icon-btn" aria-label="Refresh AI usage" title="Refresh AI usage" onClick={refresh}>
        <LuRefreshCw aria-hidden />
      </button>
    </section>
  );
}

function Dialog({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      className={wide ? "popup wide" : "popup"}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="section-heading">
        <h2 id="dialog-title">{title}</h2>
        <button aria-label="Close" className="icon-btn" onClick={close}>
          <LuX />
        </button>
      </header>
      {children}
    </dialog>
  );
}

const voiceLanguages = new Map([
  ["en-IN", "English (India)"],
  ["hi-IN", "Hindi (India)"],
  ["en-US", "English (US)"],
  ["en-GB", "English (UK)"],
]);
const defaultLanguage = navigator.language || "en-IN";
if (!voiceLanguages.has(defaultLanguage)) {
  voiceLanguages.set(defaultLanguage, `Device (${defaultLanguage})`);
}

const limits = { title: 200, description: 20000 };

function NewProject({
  initial,
  create,
  close,
}: {
  initial: string;
  create: (name: string, description: string) => Promise<void>;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({ title: "", description: initial });
  const [language, setLanguage] = useState(defaultLanguage);
  const voice = useDictation();

  function edit(field: keyof typeof draft, text: string) {
    setDraft((previous) => ({ ...previous, [field]: text }));
  }

  function fieldLabel(field: keyof typeof draft, label: string) {
    const active = voice.active?.field === field;
    const finishing = voice.active?.phase === "finishing";
    return (
      <div className="project-field-heading">
        <label htmlFor={`project-${field}`}>{label}</label>
        {voice.supported && (
          <button
            type="button"
            className="dictate"
            data-active={active}
            aria-label={active ? "Stop listening" : `Dictate ${label.toLowerCase()}`}
            aria-describedby="voice-privacy"
            disabled={busy || (active ? finishing : !!voice.active)}
            onClick={() => {
              if (active) return voice.stop();
              setError("");
              voice.start(field, language, draft[field], limits[field], (text) => edit(field, text));
            }}
          >
            {active ? <LuSquare aria-hidden fill="currentColor" /> : <LuMic aria-hidden />}
            {active ? (finishing ? "Finishing…" : "Stop") : "Dictate"}
          </button>
        )}
      </div>
    );
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || voice.active) return;
    const title = draft.title.trim();
    const description = draft.description.trim();
    if (!title || !description) return setError("Enter a project title and description.");
    setBusy(true);
    try {
      await create(title, description);
      close();
    } catch (cause) {
      setError(apiError(cause, "Could not create this project."));
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="New project"
      close={() => {
        if (!busy) close();
      }}
    >
      <form className="new-project" onSubmit={submit}>
        {voice.supported ? (
          <div className="voice-settings">
            <div className="voice-language">
              <label htmlFor="voice-language"><LuAudioLines aria-hidden /> Voice language</label>
              <select
                id="voice-language"
                value={language}
                disabled={busy || !!voice.active}
                onChange={(event) => setLanguage(event.target.value)}
              >
                {Array.from(voiceLanguages, ([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </select>
            </div>
            <p id="voice-privacy">Your browser may send audio to its speech service. Review the text before creating your project.</p>
          </div>
        ) : (
          <small>Voice input is unavailable in this browser. You can type both fields.</small>
        )}
        <div>
          {fieldLabel("title", "Project title")}
          <input
            id="project-title"
            name="title"
            placeholder="e.g. Team calendar"
            maxLength={limits.title}
            required
            readOnly={busy || voice.active?.field === "title"}
            value={draft.title}
            onChange={(event) => edit("title", event.target.value)}
          />
        </div>
        <div>
          {fieldLabel("description", "Description")}
          <textarea
            id="project-description"
            name="description"
            placeholder="What should it do, who is it for, and what constraints matter?"
            maxLength={limits.description}
            rows={6}
            required
            readOnly={busy || voice.active?.field === "description"}
            value={draft.description}
            onChange={(event) => edit("description", event.target.value)}
          />
        </div>
        {voice.active && (
          <div className="voice-status" role="status">
            <LuAudioLines aria-hidden />
            {voice.active.phase === "starting"
              ? "Waiting for microphone access…"
              : voice.active.phase === "finishing"
                ? "Finishing dictation…"
                : `Listening for the project ${voice.active.field}…`}
          </div>
        )}
        {(error || voice.error) && (
          <p className="form-error" role="alert">
            {error || voice.error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="btn secondary" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !!voice.active}>
            {busy ? "Creating…" : "Create project"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ProjectIcon({ title }: { title: string }) {
  if (/calendar|planner|task|event|schedule/i.test(title)) return <LuCalendarDays />;
  if (/game|tic.?tac|chess|puzzle/i.test(title)) return <LuGamepad2 />;
  if (/shop|commerce|store|fashion/i.test(title)) return <LuShoppingBag />;
  if (/chat|bot|assistant|\bai\b/i.test(title)) return <LuBot />;
  if (/web|portfolio|site|page/i.test(title)) return <LuPanelsTopLeft />;
  return <LuBox />;
}

function ProjectRow({
  favorite,
  toggle,
  preview,
  project,
  state,
  view,
  details,
}: {
  favorite: boolean;
  toggle: () => void;
  preview: () => void;
  project: Project;
  state: ReturnType<typeof useProjects>;
  view: () => void;
  details: () => void;
}) {
  const running = isRunning(project);
  const requested = state.currentRun === project.id;
  const checking = state.verifying === project.id;
  const status = project.status || "Pending";
  const resume = canResume(project);
  const action = resume ? "Resume workflow" : status === "Completed" ? "Run again" : "Run workflow";
  const starting = resume ? "Resuming…" : "Starting…";
  const failure = workflowError(project, state.quota);
  return (
    <li className="project">
      <div className="project-cover" data-color={project.id % 5}>
        <span className="folder"><ProjectIcon title={project.title} /></span>
        <span className="status" data-state={status}>{status}</span>
        <button className="icon-btn star" aria-label={"Favorite " + project.title} title="Favorite"
          aria-pressed={favorite} onClick={toggle}><LuStar fill={favorite ? "currentColor" : "none"} /></button>
      </div>
      <div className="row-title">
        <div>
          <h3>
            <button onClick={details}>{project.title}</button>
          </h3>
          <p>{project.description || "No description"}</p>
          {resume && (
            <small className="saved-steps">
              {project.checkpoint_steps.length} of 5 steps saved · Resume at {project.workflow_step}
            </small>
          )}
          {failure && <small className="saved-failure">{failure}</small>}
        </div>
      </div>

      <div className="row-actions">
        <button
          className="btn secondary"
          disabled={state.currentRun !== null || state.verifying !== null || running ||
            state.deleting === project.id || state.exhausted || !!state.error}
          aria-describedby={state.exhausted ? "quota-warning" : undefined}
          onClick={() => state.run(project)}
        >
          <LuPlay />
          {checking ? "Checking…" : running ? "Running…" : requested ? starting : action}
        </button>
        <button className="btn studio-entry" onClick={() => openStudio(project.id)}>
          <LuCodeXml aria-hidden />
          Open studio
        </button>
      </div>
      <div className="row-more">
        <button className="btn" onClick={preview} title="Preview saved project"><LuEye /> Preview</button>
        <button className="btn" onClick={view}>
          Outputs
          <LuArrowUpRight />
        </button>
        <button className="btn" onClick={details}>
          Details
        </button>
        <button
          aria-label={"Delete " + project.title}
          disabled={running || requested || checking || state.deleting !== null}
          className="icon-btn delete"
          onClick={() => state.remove(project)}
        >
          <LuTrash2 />
        </button>
      </div>
    </li>
  );
}

const views = { projects: "Projects", outputs: "Agent outputs", analytics: "Analytics" };
const filters = ["All", "Favorites", "Running", "Completed", "Pending", "Failed"];
export default function Dashboard() {
  const state = useProjects();
  const { projects, events, loading, error, latest, currentRun, refresh } = state;
  const [params, setParams] = useSearchParams();
  const tab = params.get("view");
  const view = tab === "analytics" || tab === "outputs" ? tab : "projects";
  const [idea, setIdea] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [previewId, setPreviewId] = useState<number>();
  const [list, setList] = useState(() => {
    try { return localStorage.getItem("codeforge.layout") === "list"; } catch { return false; }
  });
  const [favorites, setFavorites] = useState<number[]>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem("codeforge.favorites") || "[]");
      return Array.isArray(stored) ? stored.filter(Number.isSafeInteger) : [];
    } catch { return []; }
  });
  const [creating, setCreating] = useState(false);
  const [detailsId, setDetailsId] = useState<number | null>(null);
  const selected = projects.find((p) => p.id === Number(params.get("project"))) ?? projects[0];
  const focus =
    projects.find((p) => p.id === currentRun) ??
    projects.find(isRunning) ??
    projects.find((p) => p.id === latest) ??
    projects[0];
  const detail = projects.find((p) => p.id === detailsId);
  const select = (id: number) => setParams({ view: "outputs", project: String(id) });
  const event = events[0];
  const preview = projects.find(p => p.id === previewId);
  const match = (p: Project, key: string) => key === "All" ||
    (key === "Favorites" ? favorites.includes(p.id) : (p.status || "Pending") === key);
  const visible = projects.filter(p => match(p, filter) &&
    (p.title + " " + (p.description ?? "")).toLowerCase().includes(query.trim().toLowerCase()));
  function favorite(id: number) {
    const next = favorites.includes(id) ? favorites.filter(key => key !== id) : [...favorites, id];
    setFavorites(next);
    try { localStorage.setItem("codeforge.favorites", JSON.stringify(next)); } catch { /* Tab only. */ }
  }
  function resetFilter() { setQuery(""); setFilter("All"); }
  const start = () => setCreating(true);
  return (
    <div className="app-shell">
      <Sidebar active={view} projects={projects} onCreate={start} />
      <main className="dashboard">
        <div className="dashboard-inner">
          <header className="dashboard-heading">
            <div>
              <p className="eyebrow">My workspace</p>
              <h1>{views[view]}</h1>
            </div>
            <RequestUsage quota={state.quota} refresh={state.refreshQuota} />
            <button className="btn primary" onClick={() => setCreating(true)}>
              <LuPlus />
              New project
            </button>
          </header>
          {state.exhausted && (
            <p className="quota-warning" id="quota-warning" role="status">
              Daily AI limit reached. You can run workflows again after the reset. Saved steps and
              previous outputs are still available.
            </p>
          )}
          {error && (
            <div role="alert" className="form-error">
              {error}{" "}
              <button className="btn secondary" onClick={refresh}>
                Try again
              </button>
            </div>
          )}
          {event && (
            <p role="status" className={event.type === "error" ? "form-error" : "notice"}>
              {event.message}
            </p>
          )}
          {loading ? (
            <div className="skeleton" role="status"><span>Loading projects…</span><i /><i /><i /></div>
          ) : !projects.length && !error ? (
            <ProjectStart empty value={idea} update={setIdea} open={start} />
          ) : (
            <Suspense fallback={<p role="status">Loading view…</p>}>
              {view === "analytics" ? (
                <AnalyticsDashboard projects={projects} quota={state.quota} />
              ) : view === "outputs" ? (
                selected && (
                  <>
                    <label className="project-picker">
                      Project
                      <select value={selected.id} onChange={(e) => select(Number(e.target.value))}>
                        {projects.map((p) => (
                          <option value={p.id} key={p.id}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <ProjectDetails project={selected} key={selected.id} quota={state.quota} />
                  </>
                )
              ) : (
                <>
                  <ProjectStart empty={false} value={idea} update={setIdea} open={start} />
                  <section className="library" aria-label="Project library">
                    <div className="library-header">
                      <h2>My projects <span>{projects.length}</span></h2>
                      <div className="library-search">
                        <LuSearch aria-hidden />
                        <input type="search" aria-label="Search projects" placeholder="Search projects"
                          value={query} onChange={event => setQuery(event.target.value)} />
                      </div>
                      <div className="layout-toggle" role="group" aria-label="Project layout">
                        {[LuLayoutGrid, LuList].map((Icon, i) => (
                          <button key={i} className="icon-btn" aria-pressed={list === !!i}
                            title={i ? "List view" : "Grid view"} aria-label={i ? "List view" : "Grid view"}
                            onClick={() => {
                              setList(!!i);
                              try { localStorage.setItem("codeforge.layout", i ? "list" : "grid"); } catch { /* Tab only. */ }
                            }}><Icon /></button>
                        ))}
                      </div>
                    </div>
                    <select className="mobile-filter" aria-label="Filter projects" value={filter}
                      onChange={e => setFilter(e.target.value)}>
                      {filters.map(key => <option key={key} value={key}>
                        {key === "All" ? "All projects" : key}
                      </option>)}
                    </select>
                    <div className="project-filters" role="group" aria-label="Filter projects">
                      {filters.map(key =>
                        <button key={key} onClick={() => setFilter(key)} aria-pressed={key === filter}>
                          {key === "Favorites" && <LuStar />}{key}
                          <span>{projects.filter(p => match(p, key)).length}</span>
                        </button>)}
                    </div>
                    {visible.length ? (
                      <ul className="projects" data-layout={list ? "list" : "grid"}>
                        {visible.map(p => <ProjectRow key={p.id} project={p} state={state}
                          favorite={favorites.includes(p.id)} toggle={() => favorite(p.id)}
                          preview={() => setPreviewId(p.id)} view={() => select(p.id)}
                          details={() => setDetailsId(p.id)} />)}
                      </ul>
                    ) : (
                      <div className="no-match">
                        <p>{filter === "Favorites" && !query ? "Star a project to find it here." : "No projects match your search or filter."}</p>
                        <button className="btn secondary" onClick={resetFilter}>Show all projects</button>
                      </div>
                    )}
                  </section>
                </>
              )}
            </Suspense>
          )}
          {view === "projects" && !loading && (
            <>
              <ExecutionConsole project={focus} />
              <NotificationCenter events={events} />
            </>
          )}
        </div>
        {preview && <Dialog wide title={preview.title} close={() => setPreviewId(undefined)}>
          <Suspense fallback={<p role="status">Opening preview…</p>}>
            <ProjectSnapshot id={preview.id} />
          </Suspense>
        </Dialog>}
        {creating && (
          <NewProject initial={idea}
            create={async (t, d) => {
              await state.create(t, d);
              resetFilter();
              setIdea("");
              setParams({});
            }}
            close={() => setCreating(false)}
          />
        )}
        {detail && (
          <Dialog wide title={detail.title} close={() => setDetailsId(null)}>
            <Suspense fallback={<p role="status">Loading details…</p>}>
              <ProjectDetails
                project={detail}
                key={detail.id}
                assistant
                quota={state.quota}
                refreshQuota={state.refreshQuota}
              />
            </Suspense>
          </Dialog>
        )}
      </main>
    </div>
  );
}
