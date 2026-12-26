import { useEffect, useRef, useState } from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import { LuCheck, LuCopy } from "react-icons/lu";
import "./markdown.css";

export function CopyButton({ name, text }: { name: string; text: () => string }) {
  const [result, setResult] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      setResult("Copied");
    } catch {
      setResult("Select and copy manually");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setResult(""), 2600);
  }

  return (
    <button type="button" className="copy-text" onClick={copy} aria-label={name}>
      {result === "Copied" ? <LuCheck aria-hidden /> : <LuCopy aria-hidden />}
      <span aria-live="polite">{result || name}</span>
    </button>
  );
}

function CodeBlock({ children, node }: React.ComponentProps<"pre"> & ExtraProps) {
  const block = useRef<HTMLPreElement>(null);
  const code = node?.children[0];
  const classes = code?.type === "element" ? code.properties.className : undefined;
  const language = Array.isArray(classes)
    ? classes.find((value) => typeof value === "string" && value.startsWith("language-"))
    : undefined;
  return (
    <div className="markdown-code">
      <div className="markdown-code-head">
        <span>{typeof language === "string" ? language.slice(9) : "Code"}</span>
        <CopyButton name="Copy code" text={() => block.current?.textContent ?? ""} />
      </div>
      <pre ref={block} tabIndex={0}>{children}</pre>
    </div>
  );
}

const components: Components = {
  pre: CodeBlock,
  // Keep generated markup inert. External images must not trigger requests just
  // because the user opens a conversation or an agent report.
  img: ({ alt }) => <span>{alt || "Image"}</span>,
  a: ({ href, children }) =>
    href ? (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
      </a>
    ) : (
      <>{children}</>
    ),
};

export default function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown components={components}>{children}</ReactMarkdown>
    </div>
  );
}
