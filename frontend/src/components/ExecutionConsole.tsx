import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight, LuCheck, LuChevronDown, LuCircleAlert, LuLoaderCircle, LuWorkflow } from "react-icons/lu";
import api, { apiError, localTime } from "../services/api";
import type { Output, Project } from "../services/projects";
import { providers, stages, stageState } from "./workflowStages";
import "./insights.css";

function OutputPanel({ id, agent }: { id: number; agent: string }) {
  const [outputs, setOutputs] = useState<Output[]>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api.get<Output[]>("/outputs/project/" + id, { signal }).then(({ data }) => {
      if (!signal.aborted) setOutputs(data);
    }).catch(cause => {
      if (!signal.aborted) setError(apiError(cause, "Could not load this output."));
    });
    return () => controller.abort();
  }, [id, retry]);

  if (error) return (
    <p className="form-error" role="alert">{error}{" "}
      <button className="btn secondary" onClick={() => { setError(""); setRetry(value => value + 1); }}>Retry</button>
    </p>
  );
  if (!outputs) return <p role="status">Loading output…</p>;
  const latest = outputs.find(item => item.agent_name === agent);
  return (
    <>
      {latest?.output ? (
        <pre tabIndex={0} key={latest.id} aria-label={agent + " output"}>{latest.output}</pre>
      ) : <p>No output was saved for this agent.</p>}
      <Link to={"/dashboard?view=outputs&project=" + id}>View all outputs <LuArrowUpRight /></Link>
    </>
  );
}

function Workflow({ project }: { project?: Project }) {
  const detailId = useId();
  const [expanded, setExpanded] = useState<number>();
  const rows = stages.map(stage => {
    const state = stageState(project, stage.name);
    const attempt = project?.attempts?.find(item => item.step === stage.name);
    const provider = attempt && providers.get(attempt.provider);
    const retries = attempt?.retries ?? 0;
    const scheduled = state === "Running" && attempt?.retry_at;
    return { ...stage, state, provider, retries, scheduled };
  });
  const completed = rows.filter(row => row.state === "Completed").length;
  const active = expanded === undefined ? undefined : rows[expanded];
  return (
    <section className="pipeline insight-card insight-flow" aria-label="Agent workflow">
      <div className="insight-heading">
        <h2><LuWorkflow />Agent workflow</h2>
        <span title={project?.title}>{project?.title ?? "5 agents"}</span>
      </div>
      {project && (
        <div className="insight-progress">
          <span aria-live="polite">{completed} of {stages.length} steps complete</span>
          <progress value={completed} max={stages.length} aria-label="Completed workflow steps" />
          <strong>{Math.round(100 * completed / stages.length)}%</strong>
        </div>
      )}
      <ol>
        {rows.map(({ name, Icon, state, scheduled, provider, retries }, i) => (
          <li key={name} data-state={state}>
            <button aria-expanded={expanded === i} aria-controls={expanded === i ? detailId : undefined}
              onClick={() => setExpanded(expanded === i ? undefined : i)}>
              <span className="insight-node">
                {state === "Completed" ? <LuCheck /> : state === "Failed" ? <LuCircleAlert />
                  : state === "Running" ? <LuLoaderCircle className="insight-spinner" /> : <Icon />}
              </span>
              <span className="insight-step">
                <strong>{name} <LuChevronDown /></strong>
                <small>{scheduled ? `Retry ${retries} of 3 scheduled` : state}</small>
                {provider && <span>{provider}{!scheduled && retries > 0 && ` · ${retries} ${retries === 1 ? "retry" : "retries"}`}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {active && (
        <div className="insight-output" id={detailId}>
          <h3>{active.agent}</h3>
          <p>{active.detail}</p>
          {active.scheduled && <p>Retry planned for {localTime(active.scheduled)}.</p>}
          {project?.status === "Completed" ? <OutputPanel id={project.id} agent={active.agent} />
            : active.state === "Completed" && <p>Step saved. Outputs appear when all five agents finish.</p>}
        </div>
      )}
    </section>
  );
}

export default function ExecutionConsole({ project }: { project?: Project }) {
  return <Workflow key={project?.id} project={project} />;
}
