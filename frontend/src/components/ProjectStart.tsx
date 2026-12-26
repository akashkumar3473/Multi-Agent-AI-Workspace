import { useRef, useState } from "react";
import { LuArrowRight, LuMic, LuPaperclip, LuX } from "react-icons/lu";
import { supportsDictation } from "../services/useDictation";

// A project brief stays on the device until the user reviews and submits it.
export default function ProjectStart({ empty, value, update, open }: {
  empty: boolean; value: string; update: (text: string) => void; open: () => void;
}) {
  const upload = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function read(file: File) {
    setError("");
    if (!/\.(txt|md)$/i.test(file.name) || file.size > 80000) {
      setError("Choose a plain text or Markdown brief up to 20,000 characters.");
      return;
    }
    setLoading(true);
    try {
      const brief = [value.trim(), (await file.text()).trim()].filter(Boolean).join("\n\n");
      if (brief.length > 20000 || brief.includes("\0")) setError("The combined brief must be text under 20,000 characters.");
      else update(brief);
    } catch {
      setError("Could not open the brief. Paste the text instead.");
    } finally { setLoading(false); }
  }
  return <section className="project-start" aria-labelledby="start-heading">
    <svg className="build-art" aria-hidden viewBox="0 0 360 230" fill="none">
      <defs>
        <pattern id="project-mesh" width="36" height="20" patternUnits="userSpaceOnUse">
          <path d="M0 0 36 20M0 20 36 0" stroke="#d4ff96" strokeWidth=".8" opacity=".42"/>
        </pattern>
        <linearGradient id="project-side" x2="1" y2="0">
          <stop stopColor="#38785c"/><stop offset=".5" stopColor="#7cc994"/><stop offset=".501" stopColor="#346a4d"/><stop offset="1" stopColor="#1c5039"/>
        </linearGradient>
      </defs>
      <path d="M-25 198 370 -18M15 255 370 60M5 20 375 226M-1 100 275 255M202 -10V240M94 8V221M310 8V221"
        stroke="#8dd4ac" opacity=".45" strokeDasharray="3 5"/>
      {[0, 1, 2].map(i => <g key={i} transform={"translate(202 " + (151 - 40*i) + ")"} stroke={i === 2 ? "#dcffb3" : "#95e2af"}>
        <path d="M-105 0v9L0 68 105 9V0" fill="url(#project-side)"/>
        <path d="M0 -59 105 0 0 59 -105 0Z" fill={i === 2 ? "#bdf48e" : "#174c38"}/>
        <path d="M0 -59 105 0 0 59 -105 0Z" fill="url(#project-mesh)"/>
        <path d="M0 59v9"/>
      </g>)}
      <path d="M181 59 157 71 181 83M222 59 246 71 222 83M213 50 191 92" strokeWidth="6"
        strokeLinejoin="round" strokeLinecap="round" stroke="#133e31"/>
      {[[48,59],[94,134],[310,93],[311,192],[128,202]].map(([x,y]) =>
        <circle key={x} cx={x} cy={y} r="3.2" fill="#d4ff96" />)}
    </svg>
    <h2 id="start-heading">{empty ? "Start your first project" : "What do you want to build?"}</h2>
    <p>Describe your idea. Five agents help you plan, build and test it.</p>
    <div className="build-box">
      <textarea aria-label="Project idea" rows={1} maxLength={20000} placeholder="Describe a project…"
        value={value} disabled={loading} onChange={event => update(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            open();
          }
        }} />
      {value && <button className="icon-btn" aria-label="Clear idea" onClick={() => update("")}><LuX /></button>}
      <input type="file" hidden ref={upload} accept=".txt,.md" aria-label="Text brief"
        onChange={e => {
          const file = e.target.files?.[0];
          if (file) void read(file);
          e.target.value = "";
        }} />
      <button className="icon-btn" aria-label="Import a text brief" disabled={loading}
        title="Add a .txt or .md brief" onClick={() => upload.current?.click()}><LuPaperclip /></button>
      {supportsDictation() && <button className="icon-btn" aria-label="Open voice input" title="Voice input in project details" onClick={open}><LuMic /></button>}
      <button className="start-send" disabled={loading} aria-label="Review project idea" title="Review project idea" onClick={open}>
        <LuArrowRight />
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
  </section>;
}
