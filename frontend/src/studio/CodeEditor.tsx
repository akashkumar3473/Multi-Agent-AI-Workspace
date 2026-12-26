import { useEffectEvent, useLayoutEffect, useRef } from "react";
import { basicSetup } from "codemirror";
import { EditorView, keymap } from "@codemirror/view";
import { Compartment, EditorState, Transaction } from "@codemirror/state";
import { indentWithTab, redo, undo } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { json } from "@codemirror/lang-json";
import { oneDark } from "@codemirror/theme-one-dark";
import { LuRedo2, LuUndo2 } from "react-icons/lu";
import { Breadcrumbs } from "./StudioPanes";

function language(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (/^([cm]?[jt]sx?)$/.test(ext)) return javascript({ jsx: true, typescript: ext.includes("ts") });
  if (ext === "py") return python();
  if (ext === "md") return markdown();
  if (ext === "css") return css();
  if (ext === "json") return json();
  if (ext === "html" || ext === "htm") return html();
  return [];
}

interface Props {
  path: string;
  content: string;
  locked: boolean;
  reviewing: boolean;
  jump?: { line: number };
  onEdit: (value: string) => void;
}

export default function CodeEditor({ path, content, locked, reviewing, onEdit, jump }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const initial = useRef(content);
  const mode = useRef(new Compartment());
  const changed = useEffectEvent(onEdit);

  useLayoutEffect(() => {
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const themeStyle = () => {
      const override = document.documentElement.dataset.theme;
      return (override ? override === "dark" : dark.matches) ? oneDark : [];
    };
    const theme = new Compartment();
    const editor = new EditorView({
      parent: host.current!,
      doc: initial.current,
      extensions: [
        basicSetup,
        language(path),
        keymap.of([indentWithTab]),
        EditorState.tabSize.of(2),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ "aria-label": "Edit " + path }),
        theme.of(themeStyle()),
        mode.current.of([]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) changed(update.state.doc.toString());
        }),
      ],
    });
    view.current = editor;
    const updateTheme = () => editor.dispatch({ effects: theme.reconfigure(themeStyle()) });
    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    dark.addEventListener("change", updateTheme);
    return () => {
      dark.removeEventListener("change", updateTheme);
      observer.disconnect();
      editor.destroy();
      view.current = null;
    };
  }, [path]);

  useLayoutEffect(() => {
    view.current!.dispatch({ effects: mode.current.reconfigure([
      EditorState.readOnly.of(locked), EditorView.editable.of(!locked),
    ]) });
  }, [locked]);

  // Apply accepted suggestions as one undoable edit. Keep the editor mounted during review.
  useLayoutEffect(() => {
    const editor = view.current!;
    const doc = editor.state.doc;
    if (content !== doc.toString()) {
      editor.dispatch({
        changes: { from: 0, to: doc.length, insert: content },
        annotations: Transaction.userEvent.of("input.ai"),
      });
    }
  }, [content]);

  useLayoutEffect(() => {
    const editor = view.current;
    if (!editor || !jump) return;
    const line = editor.state.doc.line(Math.min(jump.line, editor.state.doc.lines));
    editor.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: "center" }),
    });
    editor.focus();
  }, [jump]);

  return (
    <>
      <div className="studio-path">
        <Breadcrumbs path={path} />
        <button className="icon-btn" aria-label="Undo" title="Undo" disabled={locked}
          onClick={() => view.current && undo(view.current)}><LuUndo2 /></button>
        <button className="icon-btn" aria-label="Redo" title="Redo" disabled={locked}
          onClick={() => view.current && redo(view.current)}><LuRedo2 /></button>
      </div>
      <div className="studio-source" ref={host} hidden={reviewing} />
    </>
  );
}
