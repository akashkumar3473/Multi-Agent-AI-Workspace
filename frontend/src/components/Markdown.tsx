import ReactMarkdown, { type Components } from "react-markdown";
import "./markdown.css";

const components: Components = {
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
