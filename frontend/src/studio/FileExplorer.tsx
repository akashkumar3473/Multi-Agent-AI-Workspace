import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  LuAtom, LuChevronDown, LuChevronRight, LuFileCode, LuFileJson, LuFilePlus2,
  LuFileText, LuFolder, LuFolderOpen, LuPalette, LuPencil, LuTrash2,
} from "react-icons/lu";
import "./explorer.css";

type SourceFile = { path: string; content: string };
type ExplorerProps = {
  files: SourceFile[];
  saved: SourceFile[];
  activePath: string;
  disabled: boolean;
  onSelect: (path: string) => void;
  onChange: (files: SourceFile[], path: string) => void;
};

// Match the server's rules for relative, portable ZIP paths.
function pathError(path: string, files: SourceFile[], original: string) {
  if (!/^[A-Za-z0-9._@()+ /-]+$/.test(path) || path.length > 240) {
    return "Use up to 240 characters. Allowed characters are A–Z, a–z, 0–9, spaces and . _ @ ( ) + / -";
  }
  for (const part of path.split("/")) {
    if (!part || part.trim() !== part || part.endsWith(".")) {
      return "Check for empty names, spaces at the edges or a dot at the end.";
    }
    if (part.toLowerCase() === ".git" || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(part.split(".")[0].trimEnd())) {
      return `“${part}” is a reserved name. Choose another name.`;
    }
  }
  const target = path.toLowerCase();
  for (const file of files) {
    if (file.path === original) continue;
    const other = file.path.toLowerCase();
    if (target === other || target.startsWith(other + "/") || other.startsWith(target + "/")) {
      return `This path conflicts with “${file.path}”. Choose a different path.`;
    }
  }
  return "";
}

type Folder = Map<string, Folder | null>;

function fileTree(files: SourceFile[]) {
  const root: Folder = new Map();
  for (const file of files) {
    const parts = file.path.split("/");
    const name = parts.pop()!;
    let folder = root;
    for (const part of parts) {
      const child: Folder = folder.get(part) ?? new Map();
      folder.set(part, child);
      folder = child;
    }
    folder.set(name, null);
  }
  return root;
}

function FileIcon({ name }: { name: string }) {
  if (/\.[jt]sx$/i.test(name)) return <LuAtom className="explorer-react" />;
  if (/\.css$/i.test(name)) return <LuPalette className="explorer-css" />;
  if (/\.json$/i.test(name)) return <LuFileJson className="explorer-json" />;
  if (/\.(m?js|ts|html?|py)$/i.test(name)) return <LuFileCode className="explorer-code" />;
  return <LuFileText />;
}

export default function FileExplorer({
  files, saved, activePath, disabled, onSelect, onChange,
}: ExplorerProps) {
  const [closed, setClosed] = useState(new Set<string>());
  const [renaming, setRenaming] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const savedText = new Map(saved.map(file => [file.path, file.content]));
  const dirty = new Set(files.filter(file => savedText.get(file.path) !== file.content).map(file => file.path));
  const atLimit = files.length >= 100;

  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [activePath]);

  function change(next: SourceFile[], path: string) {
    // Reveal new files, including moves into previously collapsed folders.
    setClosed(new Set([...closed].filter(folder => !path.startsWith(folder + "/"))));
    onChange(next, path);
  }

  function openDialog(rename: boolean) {
    if (!input.current || !dialog.current) return;
    setRenaming(rename);
    setError("");
    const start = activePath.lastIndexOf("/") + 1;
    input.current.value = rename ? activePath : activePath.slice(0, start);
    dialog.current.showModal();
    input.current.setSelectionRange(start, input.current.value.length);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled || !input.current || (!renaming && atLimit)) return;
    const path = input.current.value;
    const problem = pathError(path, files, renaming ? activePath : "");
    if (problem) {
      setError(problem);
      input.current.focus();
      return;
    }
    dialog.current?.close();
    if (renaming && path === activePath) return;
    const next = renaming
      ? files.map(file => file.path === activePath ? { ...file, path } : file)
      : [...files, { path, content: "" }];
    change(next, path);
  }

  function remove() {
    if (!window.confirm(`Delete “${activePath}” and its unsaved edits?\nRemember to update any imports.`)) return;
    const index = files.findIndex(file => file.path === activePath);
    const next = files.filter(file => file.path !== activePath);
    change(next, next[Math.min(index, next.length - 1)]?.path ?? "");
  }

  function toggle(path: string) {
    const next = new Set(closed);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setClosed(next);
  }

  function rows(folder: Folder, prefix = "", depth = 0): React.ReactNode {
    const entries = [...folder].sort(([a, left], [b, right]) =>
      Number(!left) - Number(!right) || a.localeCompare(b, undefined, { numeric: true }),
    );
    return (
      <ul>
        {entries.map(([name, child]) => {
          const path = prefix + name;
          const open = !closed.has(path);
          const active = activePath === path;
          return (
            <li key={path}>
              <button
                type="button"
                style={{ paddingLeft: 6 + Math.min(depth, 5) * 12 + (child ? 0 : 18) }}
                title={path + (dirty.has(path) ? " • Unsaved" : "")}
                aria-label={name}
                aria-expanded={child ? open : undefined}
                aria-current={active ? "true" : undefined}
                disabled={!child && disabled}
                ref={active ? current : undefined}
                onClick={() => child ? toggle(path) : onSelect(path)}
              >
                {child ? (
                  open ? <><LuChevronDown /><LuFolderOpen /></> : <><LuChevronRight /><LuFolder /></>
                ) : <FileIcon name={name} />}
                <span>{name}</span>
                {dirty.has(path) && <i aria-hidden="true" />}
              </button>
              {child && open && rows(child, path + "/", depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <aside className="studio-explorer" aria-label="File explorer">
      <div className="explorer-tools">
        <h2>Explorer</h2>
        <button type="button" className="icon-btn" aria-label="New file"
          title={atLimit ? "Maximum of 100 files" : "New file"}
          onClick={() => openDialog(false)} disabled={disabled || atLimit}>
          <LuFilePlus2 />
        </button>
        <button type="button" className="icon-btn" aria-label="Rename file" title="Rename file"
          onClick={() => openDialog(true)} disabled={disabled || !activePath}>
          <LuPencil />
        </button>
        <button type="button" className="icon-btn" aria-label="Delete file" title="Delete file"
          onClick={remove} disabled={disabled || !activePath}>
          <LuTrash2 />
        </button>
      </div>
      <div className="explorer-tree">
        {files.length ? rows(fileTree(files)) : <p>No files yet. Choose New file to add your first file.</p>}
        {atLimit && <p>100 file limit reached.</p>}
      </div>
      <dialog ref={dialog} className="explorer-dialog" aria-labelledby="explorer-title">
        <form onSubmit={submit}>
          <h2 id="explorer-title">{renaming ? "Rename file" : "New file"}</h2>
          <label>
            File path
            <input
              ref={input} required autoComplete="off" autoCapitalize="none" spellCheck={false}
              placeholder="src/styles.css" aria-describedby="explorer-help"
              aria-invalid={!!error} onChange={() => setError("")}
            />
          </label>
          <p id="explorer-help">
            {renaming
              ? "Change the path to move the file. Update its imports separately."
              : "Use forward slashes to create folders, for example src/styles.css."}
          </p>
          {error && <p role="alert" className="form-error">{error}</p>}
          <div>
            <button type="button" className="btn secondary" onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn primary" disabled={disabled}>{renaming ? "Rename" : "Create file"}</button>
          </div>
        </form>
      </dialog>
    </aside>
  );
}
