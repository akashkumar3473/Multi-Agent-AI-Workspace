import { useMemo } from "react";
import { diffLines } from "diff";
import { LuCheck, LuSparkles } from "react-icons/lu";

interface Props {
  fixing: boolean;
  before: string;
  after: string;
  onDiscard: () => void;
  onApply: () => void;
}

export function FileDiff({ before, after, fixing }: Pick<Props, "before" | "after" | "fixing">) {
  const changes = useMemo(() => diffLines(before, after, { timeout: 100, maxEditLength: 1500 }), [before, after]);
  return (
      <div className="studio-diff" role="region" tabIndex={0} aria-label="Suggested changes">
        <div><LuSparkles /> {fixing ? "Review fix" : "Review edit"} <span>− Removed</span><span>+ Added</span></div>
        {changes ? changes.map((change, i) => (
          <pre key={i} className={change.added ? "studio-added" : change.removed ? "studio-removed" : ""}>
            {change.value.replace(/^.+|^\n/gm, (line) =>
              (change.added ? "+ " : change.removed ? "− " : "  ") + line)}
          </pre>
        )) : (
          <>
            <h3>Original</h3><pre className="studio-removed">{before}</pre>
            <h3>Suggestion</h3><pre className="studio-added">{after}</pre>
          </>
        )}
      </div>
  );
}

export default function EditReview({ before, after, fixing, onDiscard, onApply }: Props) {
  return (
    <>
      <FileDiff before={before} after={after} fixing={fixing} />
      <div className="studio-review">
        <button className="btn secondary" onClick={onDiscard}>{fixing ? "Discard fix" : "Discard"}</button>
        <button className="btn primary" onClick={onApply}><LuCheck /> {fixing ? "Keep fix" : "Apply changes"}</button>
      </div>
    </>
  );
}
