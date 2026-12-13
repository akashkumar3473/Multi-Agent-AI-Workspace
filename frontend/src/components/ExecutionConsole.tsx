import { LuBraces, LuCheck, LuFileText, LuFlaskConical, LuNetwork, LuSearch } from "react-icons/lu";
import type { Project } from "../services/projects";

const stages = [
  ["Research", LuSearch],
  ["Architecture", LuNetwork],
  ["Coding", LuBraces],
  ["Testing", LuFlaskConical],
  ["Documentation", LuFileText],
] as const;

export default function ExecutionConsole({ project }: { project?: Project }) {
  const step = project?.workflow_step;
  const parallel = step === "Research + Architecture";
  const current = stages.findIndex(([name]) => name === step);
  const status = project?.status;
  return (
    <section className="pipeline">
      <div className="section-heading">
        <h2>Agent workflow</h2>
        <span>{project?.title ?? "5 agents"}</span>
      </div>
      <ol>
        {stages.map(([name, Icon], i) => {
          const here = parallel ? i < 2 : i === current;
          const done =
            status === "Completed" ||
            (current > i && (status === "Running" || status === "Failed"));
          const label = done
            ? "Completed"
            : here && status === "Running"
              ? "Running"
              : here && status === "Failed"
                ? "Failed"
                : "Waiting";
          return (
            <li key={name} data-state={label}>
              <div className="stage-icon">{done ? <LuCheck /> : <Icon />}</div>
              <div>
                <strong>{name}</strong>
                <small>{label}</small>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
