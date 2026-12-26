import { useState } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight, LuChartPie, LuChevronDown, LuCpu, LuGauge, LuWorkflow } from "react-icons/lu";
import { localTime } from "../services/api";
import type { Project } from "../services/projects";
import type { Quota } from "../services/quota";
import { providers, stages, stageState } from "./workflowStages";
import "./insights.css";

const labels = ["Completed", "Running", "Pending", "Failed"] as const;
const colors = ["var(--insight-done)", "var(--insight-running)", "var(--insight-waiting)", "var(--insight-failed)"];

function StatusChart({ projects }: { projects: Project[] }) {
  const [filter, setFilter] = useState<string>();
  const total = projects.length;
  const groups = labels.map(name => projects.filter(p => p.status?.toLowerCase() === name.toLowerCase()));
  const selected = groups.find((group, i) => group.length > 0 && labels[i] === filter);
  return (
    <section className="insight-card">
      <div className="insight-heading">
        <h2><LuChartPie />Project status</h2>
        <span>{total} {total === 1 ? "project" : "projects"}</span>
      </div>
      {total ? (
        <div className="insight-status">
          <div className="insight-ring">
            <svg viewBox="0 0 100 100" role="img" aria-label="Project status breakdown">
              <g transform="rotate(-90 50 50)" fill="none" strokeWidth="10">
                <circle cx="50" cy="50" r="44" stroke="var(--line)" />
                {groups.map((group, i) => {
                  const start = groups.slice(0, i).reduce((sum, list) => sum + list.length, 0);
                  return group.length > 0 && (
                    <circle key={labels[i]} cx="50" cy="50" r="44" pathLength={total} stroke={colors[i]}
                      opacity={selected && selected !== group ? 0.35 : 1}
                      strokeDasharray={group.length + " " + total} strokeDashoffset={-start}>
                      <title>{labels[i] + " · " + group.length}</title>
                    </circle>
                  );
                })}
              </g>
            </svg>
            <span><strong>{Math.round(100 * groups[0].length / total)}%</strong>Completion</span>
          </div>
          <div className="insight-status-list">
            {groups.map((group, i) => (
              <button key={labels[i]} disabled={!group.length} aria-expanded={selected === group}
                onClick={() => setFilter(selected === group ? undefined : labels[i])}>
                <i style={{ backgroundColor: colors[i] }} />{labels[i]}<b>{group.length}</b><LuChevronDown />
              </button>
            ))}
          </div>
        </div>
      ) : <p>No projects to analyze yet.</p>}
      {selected && (
        <div className="insight-projects">
          {selected.map(project => (
            <Link key={project.id} to={"/dashboard?view=outputs&project=" + project.id}>
              {project.title}<LuArrowUpRight />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function WorkflowChart({ projects }: { projects: Project[] }) {
  const [current, setCurrent] = useState(false);
  const steps = new Map<string, number>();
  for (const project of projects) {
    const step = project.workflow_step || "Pending";
    steps.set(step, (steps.get(step) ?? 0) + 1);
  }
  return (
    <section className="insight-card">
      <div className="insight-heading">
        <h2><LuWorkflow />{current ? "Current workflow steps" : "Workflow progress"}</h2>
        <button className="insight-switch" onClick={() => setCurrent(!current)}>
          {current ? "Show progress" : "Show current steps"}
        </button>
      </div>
      <p>{current ? "Latest step for each project." : "Completed steps across all projects, including saved progress."}</p>
      <ul className="insight-bars">
        {current ? Array.from(steps).map(([name, count]) => (
          <li key={name}>
            <span>{name}</span>
            <progress aria-label={name + " projects"} value={count} max={projects.length || 1} />
            <b>{count} / {projects.length}</b>
          </li>
        )) : stages.map(({ name, Icon }) => {
          const completed = projects.filter(p => stageState(p, name) === "Completed").length;
          return (
            <li key={name}>
              <span><Icon />{name}</span>
              <progress aria-label={name + " steps completed"} value={completed} max={projects.length || 1} />
              <b>{completed} / {projects.length}</b>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ProviderChart({ projects }: { projects: Project[] }) {
  const steps = projects.flatMap(project => project.attempts ?? []);
  const retries = steps.reduce((total, step) => total + step.retries, 0);
  const counts = new Map<string, number>();
  for (const step of steps) {
    const name = providers.get(step.provider) ?? "Other";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return (
    <section className="insight-card">
      <div className="insight-heading">
        <h2><LuCpu />AI providers</h2>
        <span>{retries} {retries === 1 ? "retry" : "retries"}</span>
      </div>
      {steps.length === 0 ? <p>Provider data will appear as agents run.</p> : (
        <>
          <p>Most recent provider recorded for each agent step, across all projects.</p>
          <ul className="insight-bars">
            {Array.from(counts).sort((a, b) => b[1] - a[1]).map(([provider, count]) => (
              <li key={provider}>
                <span>{provider}</span>
                <progress aria-label={provider + " share of recorded steps"} value={count} max={steps.length} />
                <b>{count} {count === 1 ? "step" : "steps"}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function UsageCard({ quota }: { quota?: Quota | null }) {
  return (
    <section className="insight-card">
      <div className="insight-heading"><h2><LuGauge />Today’s AI usage</h2></div>
      {quota ? (
        <>
          <div className="insight-usage">
            <strong>{quota.used}</strong>
            <span>{quota.limit != null ? "of " + quota.limit + " requests used" : quota.used === 1 ? "request used" : "requests used"}</span>
          </div>
          {quota.limit != null && quota.limit > 0 && (
            <progress aria-label="Requests used today" max={quota.limit} value={quota.used} />
          )}
          <p>Includes chat, retries and provider switches. Resets {localTime(quota.resets_at)}.</p>
        </>
      ) : <p>{quota === null ? "Request usage is currently unavailable." : "Loading request usage…"}</p>}
    </section>
  );
}

export default function AnalyticsDashboard({ projects, quota }: { projects: Project[]; quota?: Quota | null }) {
  return (
    <div className="insight-grid">
      <StatusChart projects={projects} />
      <WorkflowChart projects={projects} />
      <UsageCard quota={quota} />
      <ProviderChart projects={projects} />
    </div>
  );
}
