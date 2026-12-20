import { useRef } from "react";
import { LuHistory, LuX } from "react-icons/lu";
import type { PreviewFile } from "./preview";

export type Batch = { path: string; before?: string; after: string }[];

export default function AIRollback({ batch, files, disabled, onRestore, onDismiss }: {
  batch: Batch;
  files: PreviewFile[];
  disabled: boolean;
  onRestore: (next: PreviewFile[]) => void;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const affected = new Map(batch.map(change => [change.path, change]));
  const conflicts = batch.filter(({ path, after }) => files.find(file => file.path === path)?.content !== after);

  function restore() {
    if (disabled || conflicts.length) return;
    const next = files.flatMap(file => {
      const change = affected.get(file.path);
      if (!change) return [file];
      return change.before === undefined ? [] : [{ path: file.path, content: change.before }];
    });
    dialog.current?.close();
    onRestore(next);
  }

  return (
    <>
      <div className="studio-banner fix-banner">
        <span>AI changed {batch.length} {batch.length === 1 ? "file" : "files"}.</span>
        <button disabled={disabled} onClick={() => dialog.current?.showModal()}>Roll back AI changes</button>
      </div>
      <dialog className="tool-dialog" aria-labelledby="rollback-heading" ref={dialog}>
        <header>
          <h2 id="rollback-heading">Roll back AI changes</h2>
          <button className="icon-btn" onClick={() => dialog.current?.close()} aria-label="Cancel rollback"><LuX /></button>
        </header>
        <div className="tool-stack">
          <p>Restore the files as they were before the last AI edit, including unsaved drafts. Other files stay as they are.</p>
          {batch.map(item => <div className="version-row" key={item.path}>
            <span>{item.path}</span>
            <small>{conflicts.includes(item) ? "Changed since" : item.before === undefined ? "Remove new file" : "Restore"}</small>
          </div>)}
          {conflicts.length > 0 && <p role="alert" className="form-error">
            Rollback paused to protect newer work. Undo later changes to the marked files first or keep the current files.
          </p>}
          <small>Use Save all after rollback to create a saved version. This shortcut lasts until you reload or switch versions.</small>
          <div className="site-actions">
            <button className="btn secondary" onClick={() => { dialog.current?.close(); onDismiss(); }}>Keep current files</button>
            <button className="btn primary" disabled={disabled || !!conflicts.length} onClick={restore}>
              <LuHistory /> Confirm rollback
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
