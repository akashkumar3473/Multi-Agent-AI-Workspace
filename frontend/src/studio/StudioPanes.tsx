import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LuAtom, LuFileCode, LuFileJson, LuFileText, LuPalette, LuX } from "react-icons/lu";
import type { PreviewFile } from "./preview";

export function FileIcon({ name }: { name: string }) {
  if (/\.[jt]sx$/i.test(name)) return <LuAtom className="explorer-react" />;
  if (/\.css$/i.test(name)) return <LuPalette className="explorer-css" />;
  if (/\.json$/i.test(name)) return <LuFileJson className="explorer-json" />;
  if (/\.(m?js|ts|html?|py)$/i.test(name)) return <LuFileCode className="explorer-code" />;
  return <LuFileText />;
}

interface TabProps {
  active: string;
  tabs: string[];
  files: PreviewFile[];
  saved: PreviewFile[];
  locked: boolean;
  select: (path: string) => void;
  close: (path: string) => void;
}

export function OpenFiles({ active, tabs, files, saved, locked, select, close }: TabProps) {
  const current = useRef<HTMLDivElement>(null);
  const savedText = new Map(saved.map(file => [file.path, file.content]));
  const openText = new Map(files.map(file => [file.path, file.content]));
  const names = tabs.map(path => path.split("/").at(-1)!);

  useLayoutEffect(() => {
    const strip = current.current;
    const visible = strip?.querySelector('[aria-current="true"]')?.parentElement;
    if (!strip || !visible) return;
    const reveal = () => {
      const row = strip.getBoundingClientRect();
      const tab = visible.getBoundingClientRect();
      if (tab.left < row.left) strip.scrollLeft -= row.left - tab.left;
      if (tab.right > row.right) strip.scrollLeft += tab.right - row.right;
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    reveal();
    return () => observer.disconnect();
  }, [active, tabs]);

  return (
    <div className="open-files" ref={current} role="group" aria-label="Open files">
      {tabs.map((path, i) => {
        const dirty = openText.get(path) !== savedText.get(path);
        const duplicate = names.indexOf(names[i]) !== names.lastIndexOf(names[i]);
        return (
          <div key={path} data-current={path === active}>
            <button aria-current={path === active ? "true" : undefined} disabled={locked}
              onClick={() => select(path)} title={path + (dirty ? " • Unsaved" : "")}
              aria-label={"Switch to " + path + (dirty ? " (unsaved)" : "")}>
              <FileIcon name={names[i]} />
              <span>{duplicate ? path : names[i]}</span>
              {dirty && <i aria-hidden="true" />}
            </button>
            {tabs.length > 1 && <button type="button" disabled={locked} className="tab-close"
              onClick={() => close(path)} title="Close tab" aria-label={"Close tab " + path}><LuX /></button>}
          </div>
        );
      })}
    </div>
  );
}

export function SplitHandle({ percent, setPercent, minimums }: {
  percent: number;
  setPercent: (value: number) => void;
  minimums: { editor: number; preview: number };
}) {
  const divider = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(Infinity);
  const range = useRef<{ start: number; width: number } | null>(null);
  // Use the space shared by the panes, excluding the explorer and divider.
  useLayoutEffect(() => {
    const handle = divider.current!;
    const editor = handle.previousElementSibling!;
    const preview = handle.nextElementSibling!;
    const observer = new ResizeObserver(() => {
      const total = editor.getBoundingClientRect().width + preview.getBoundingClientRect().width;
      if (total) setWidth(total);
    });
    observer.observe(editor);
    observer.observe(preview);
    return () => observer.disconnect();
  }, []);
  const min = Math.max(32, Math.round(100 * minimums.editor / width));
  const max = Math.min(68, Math.round(100 - 100 * minimums.preview / width));
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));
  const current = clamp(percent);
  return (
    <div ref={divider} className="split-handle" role="separator" aria-label="Resize editor and preview" tabIndex={0}
      aria-controls="studio-editor-pane" aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max}
      aria-valuenow={current} aria-valuetext={current + "% editor width"}
      title="Drag or use arrow keys to resize. Double-click to reset."
      onDoubleClick={() => setPercent(50)}
      onKeyDown={event => {
        const { key } = event;
        if (!["ArrowLeft", "ArrowRight", "Home", "End", "Enter"].includes(key)) return;
        event.preventDefault();
        if (key === "Home" || key === "End") setPercent(key === "Home" ? min : max);
        else setPercent(key === "Enter" ? 50 : clamp(current + (key === "ArrowRight" ? 2 : -2)));
      }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        const handle = event.currentTarget;
        const left = handle.previousElementSibling!.getBoundingClientRect();
        const right = handle.nextElementSibling!.getBoundingClientRect();
        range.current = { start: left.left + handle.offsetWidth / 2, width: left.width + right.width };
        handle.setPointerCapture(event.pointerId);
      }}
      onLostPointerCapture={() => { range.current = null; }}
      onPointerMove={event => {
        const extent = range.current;
        if (!extent || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        setPercent(clamp(100 * (event.clientX - extent.start) / extent.width));
      }}
    />
  );
}

export function Breadcrumbs({ path }: { path: string }) {
  const parts = path.split("/");
  const name = parts.pop();
  const parents: ReactNode = parts.length > 0 && <span>{parts.join(" / ")} / </span>;
  return <div className="editor-crumbs" title={path}><FileIcon name={path} />{parents}<b>{name}</b></div>;
}
