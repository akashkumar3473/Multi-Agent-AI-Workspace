import { useRef, useState } from "react";
import { LuCheck, LuPalette, LuX } from "react-icons/lu";
import { preference, setAppearance, type Appearance } from "../services/appearance";

const options = [
  ["system", "System", "linear-gradient(135deg,#f7faf9 50%,#15352b 50%)"],
  ["light", "Light", "#f4f7f5"],
  ["dark", "Emerald dark", "#153e32"],
  ["midnight", "Midnight blue", "#233b72"],
  ["oled", "OLED black", "#000"],
  ["violet", "Violet", "#734fc4"],
] as const;

export default function AppearanceButton({ compact = false }: { compact?: boolean }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState<Appearance>(preference);
  return <>
    <button className={compact ? "icon-btn" : "side-control"} aria-label="Appearance" title="Appearance"
      onClick={() => { setCurrent(preference()); modal.current?.showModal(); }}>
      <LuPalette />{!compact && <span>Appearance</span>}
    </button>
    <dialog className="settings-modal" ref={modal} aria-labelledby="theme-title">
      <header><h2 id="theme-title">Appearance</h2>
        <button className="icon-btn" aria-label="Close appearance" onClick={() => modal.current?.close()}><LuX /></button>
      </header>
      <p>Choose a workspace theme for this browser.</p>
      <div className="themes">
        {options.map(([key, label, color]) => <button key={key} aria-pressed={current === key}
          onClick={() => { setCurrent(key); setAppearance(key); }}>
          <i style={{ background: color }} />{label}{current === key && <LuCheck />}
        </button>)}
      </div>
    </dialog>
  </>;
}
