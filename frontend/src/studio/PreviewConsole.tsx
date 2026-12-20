import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  LuChevronDown, LuChevronUp, LuCircleAlert, LuInfo, LuSparkles, LuTerminal, LuTrash2, LuTriangleAlert,
} from "react-icons/lu";
import { redactDiagnostic } from "./consoleBridge";
import type { PreviewFile } from "./preview";
import "./console.css";

const levels = {
  log: { label: "Log", Icon: LuTerminal },
  info: { label: "Info", Icon: LuInfo },
  warn: { label: "Warning", Icon: LuTriangleAlert },
  error: { label: "Error", Icon: LuCircleAlert },
};

type Level = keyof typeof levels;
type Issue = { message: string; path: string; buttonId?: string };
type Entry = Issue & { level: Level; id: number; count: number };

export interface ConsoleActions {
  locked: boolean;
  exhausted: boolean;
  fixing: boolean;
  onOpen: (path: string) => void;
  onFix: (path: string, diagnostic: string, buttonId?: string) => void;
  onProjectFix: (path: string, diagnostic: string, buttonId?: string) => void;
}

interface Props extends ConsoleActions {
  frame: RefObject<HTMLIFrameElement | null>;
  run?: { channel: string; files: PreviewFile[]; paths: string[]; problem?: Issue };
  stale: boolean;
  expanded: boolean;
  onExpand: (value: boolean) => void;
}

function append(rows: Entry[], entry: Entry) {
  const last = rows.at(-1);
  if (last && last.level === entry.level && last.message === entry.message &&
      last.path === entry.path && last.buttonId === entry.buttonId) {
    return [...rows.slice(0, -1), { ...last, count: last.count + 1 }];
  }
  return [...rows.slice(-99), entry];
}

export default function PreviewConsole({
  frame, run, stale, expanded, onExpand, locked, fixing, exhausted, onOpen, onFix, onProjectFix,
}: Props) {
  const [rows, setRows] = useState<Entry[]>(() => run?.problem
    ? [{ ...run.problem, level: "error", id: 0, count: 1 }] : []);
  const [dismissed, setDismissed] = useState(false);
  const [filter, setFilter] = useState<"error" | "warn" | "all">("all");
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const errors = rows.reduce((n, row) => n + (row.level === "error" ? row.count : 0), 0);
  const warnings = rows.reduce((n, row) => n + (row.level === "warn" ? row.count : 0), 0);
  const open = expanded || (!dismissed && errors > 0);
  const visible = filter === "all" ? rows : rows.filter(row => row.level === filter);

  useLayoutEffect(() => {
    if (stale || !run || run.problem) return;
    const source = frame.current?.contentWindow;
    if (!source) return;
    // A sandboxed srcdoc has an opaque origin. Pin messages to this exact
    // window, this preview build and the frontend sources in its bundle.
    let accepted = 0;
    function receive(event: MessageEvent) {
      if (event.source !== source || event.origin !== "null" || accepted >= 500) return;
      const data = event.data;
      if (data?.type !== "codeforge:console" || data.channel !== run?.channel ||
          typeof data.level !== "string" || !Object.hasOwn(levels, data.level) ||
          typeof data.message !== "string" || !data.message || data.message.length > 1200) return;
      if (data.path !== undefined && !run?.paths.includes(data.path)) return;
      const path = data.path ?? (run?.paths.length === 1 ? run.paths[0] : "");
      const entry: Entry = {
        id: ++accepted, level: data.level, path, message: redactDiagnostic(data.message), count: 1,
        buttonId: typeof data.buttonId === "string" && /^[\w-]{1,80}$/.test(data.buttonId) ? data.buttonId : undefined,
      };
      setRows(current => append(current, entry));
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [frame, run, stale]);

  useLayoutEffect(() => {
    if (open && list.current && follow.current) list.current.scrollTop = list.current.scrollHeight;
  }, [open, rows, filter]);

  function toggle() {
    setDismissed(open);
    onExpand(!open);
    follow.current = true;
  }

  function show(group: "warn" | "error") {
    setFilter(open && filter === group ? "all" : group);
    onExpand(true);
    follow.current = true;
  }

  return (
    <section className="preview-console" aria-label="Live console" data-open={open}>
      <div className="console-bar">
        <button className="console-toggle" onClick={toggle} aria-expanded={open} aria-label="Console">
          <LuTerminal /> Console {open ? <LuChevronDown /> : <LuChevronUp />}
        </button>
        {stale && <small>Updating…</small>}
        <div className="console-counts" role="group" aria-label="Filter messages">
          <button className="console-error" aria-label="Errors" aria-pressed={open && filter === "error"}
            title="Filter errors" onClick={() => show("error")}><LuCircleAlert />{errors}</button>
          <button className="console-warn" aria-label="Warnings" aria-pressed={open && filter === "warn"}
            title="Filter warnings" onClick={() => show("warn")}><LuTriangleAlert />{warnings}</button>
        </div>
        <button aria-label="Clear console" title="Clear console" disabled={!rows.length} onClick={() => {
          setRows([]);
          setFilter("all");
          onExpand(open);
          setDismissed(false);
          follow.current = true;
        }}><LuTrash2 /></button>
      </div>
      {open && <>
        {errors > 0 && <p className="console-help" role="status">
          {fixing ? "Your original files stay open while Studio checks the fix." :
            exhausted ? "AI limit reached. Requests reset at midnight UTC." :
            "Fix with AI sends this file and error to a free model, with one retry if needed. Remove secrets first."}
        </p>}
        <div className="console-list" role="log" aria-label="Console messages" aria-live="off" tabIndex={0}
          ref={list} onScroll={event => {
            const node = event.currentTarget;
            follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 32;
          }}>
          {!visible.length && <p>{filter === "all" ? "Logs, warnings and errors from this preview appear here." :
            filter === "error" ? "No errors. Select Errors again to show all messages." :
            "No warnings. Select Warnings again to show all messages."}</p>}
          {visible.map(row => {
            const { Icon, label } = levels[row.level];
            const file = row.path && run?.files.find(item => item.path === row.path);
            const tooLong = file && file.content.length > 40000 && Array.from(file.content).length > 40000;
            return (
              <div key={row.id} className={"console-row console-" + row.level}>
                <Icon aria-label={label} role="img" />
                <div>
                  <div className="console-location">
                    {file && <button title="Open file" onClick={() => onOpen(file.path)}
                      disabled={stale || locked}>{file.path}</button>}
                    {row.count > 1 && <span>×{row.count}</span>}
                  </div>
                  <pre>{row.message}</pre>
                  {row.level === "error" && file && (tooLong ?
                    <small>AI fixes support up to 40,000 characters per file.</small> :
                    <div className="console-fixes">
                      <button className="btn secondary console-fix" disabled={locked || exhausted || stale}
                        onClick={() => onFix(file.path, Array.from(row.message).slice(0, 1000).join(""), row.buttonId)}>
                        <LuSparkles /> Fix with AI
                      </button>
                      <button className="btn secondary console-fix" disabled={locked || exhausted || stale}
                        onClick={() => onProjectFix(file.path, Array.from(row.message).slice(0, 1000).join(""), row.buttonId)}>
                        Fix across files
                      </button>
                    </div>)}
                </div>
              </div>
            );
          })}
        </div>
      </>}
    </section>
  );
}
