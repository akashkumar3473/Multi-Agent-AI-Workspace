import { LuBraces, LuCheck, LuFileText, LuFlaskConical, LuNetwork, LuSearch } from "react-icons/lu";
import type { Project } from "../services/projects";

const stages = [
  ["Research", LuSearch],
  ["Architecture", LuNetwork],
  ["Coding", LuBraces],
  ["Testing", LuFlaskConical],
  ["Documentation", LuFileText],
] as const;

const providers = new Map([
  ["GEMINI", "Gemini"],
  ["GROQ", "Groq"],
  ["OPENROUTER", "OpenRouter"],
]);

export default function ExecutionConsole({ project }: { project?: Project }) {
  const step = project?.workflow_step;
  const parallel = step === "Research + Architecture";
  const status = project?.status;
  const saved = project?.checkpoint_steps ?? [];
  const completed = stages.filter(([name]) => status === "Completed" || saved.includes(name)).length;
  return (
    <section className="pipeline">
      <div className="section-heading">
        <h2>Agent workflow</h2>
        <span>{project?.title ?? "5 agents"}</span>
      </div>
      {project && (
        <div className="workflow-progress">
          <progress value={completed} max={stages.length} aria-label="Completed workflow steps" />
          <span aria-live="polite">{completed} of {stages.length} steps complete</span>
        </div>
      )}
      <ol>
        {stages.map(([name, Icon], i) => {
          const here = parallel ? i < 2 : name === step;
          // Parallel steps can finish in either order. Only this attempt's checkpoints count.
          const done = status === "Completed" || saved.includes(name);
          const label = done
            ? "Completed"
            : here && status === "Running"
              ? "Running"
              : here && status === "Failed"
                ? "Failed"
                : "Waiting";
          const attempt = project?.attempts?.find((item) => item.step === name);
          const provider = attempt && providers.get(attempt.provider);
          const retries = attempt?.retries ?? 0;
          const scheduled = label === "Running" && attempt?.retry_at;
          return (
            <li key={name} data-state={label}>
              <div className="stage-icon">{done ? <LuCheck /> : <Icon />}</div>
              <div className="stage-description">
                <strong>{name}</strong>
                <small>{scheduled ? `Retry ${retries} of 3 scheduled` : label}</small>
                {provider && (
                  <span className="stage-provider">
                    {provider}
                    {!scheduled && retries > 0 && ` · ${retries} ${retries === 1 ? "retry" : "retries"}`}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
