import type { Project } from "../services/projects";

export default function AnalyticsDashboard({ projects }: { projects: Project[] }) {
  const labels = ["Completed", "Running", "Pending", "Failed"];
  const colors = ["#3d9667", "#638ddd", "#d5ac54", "#d66d6d"];
  const counts = labels.map(
    (label) => projects.filter((p) => p.status?.toLowerCase() === label.toLowerCase()).length,
  );
  return (
    <div className="analytics">
      <section className="summary">
        <h2>Project status</h2>
        {projects.length > 0 ? (
          <div className="chart">
            <svg viewBox="0 0 100 100" role="img" aria-label="Project status breakdown">
              <g transform="rotate(-90 50 50)" fill="none" strokeWidth="11">
                {counts.map((count, i) => {
                  const start = counts.slice(0, i).reduce((sum, n) => sum + n, 0);
                  return (
                    count > 0 && (
                      <circle
                        key={labels[i]}
                        cx="50"
                        cy="50"
                        r="44"
                        pathLength={projects.length}
                        stroke={colors[i]}
                        strokeDasharray={count + " " + projects.length}
                        strokeDashoffset={-start}
                      >
                        <title>{labels[i] + " · " + count}</title>
                      </circle>
                    )
                  );
                })}
              </g>
            </svg>
            <span>
              <strong>{projects.length}</strong>Total
            </span>
          </div>
        ) : (
          <p>No projects to analyze yet.</p>
        )}
        <ul>
          {labels.map((name, i) => (
            <li key={name}>
              <i style={{ backgroundColor: colors[i] }} />
              {name}
              <b>{counts[i]}</b>
            </li>
          ))}
        </ul>
      </section>
      <section className="summary">
        <h2>Current workflow steps</h2>
        <p>Where your projects stand now</p>
        <ul>
          {Object.entries(
            projects.reduce<Record<string, number>>((map, p) => {
              const step = p.workflow_step || "Pending";
              map[step] = (map[step] ?? 0) + 1;
              return map;
            }, {}),
          ).map(([name, value]) => (
            <li key={name} className="step-count">
              {name}
              <b>{value}</b>
              <progress value={value} max={projects.length} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
