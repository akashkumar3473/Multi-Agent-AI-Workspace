import { useEffect, useRef, useState } from "react";
import {
  LuArrowLeft, LuArrowRight, LuCheck, LuCodeXml, LuGlobe,
  LuPause, LuPlay, LuRotateCcw, LuTimer, LuX,
} from "react-icons/lu";
import { stages } from "../components/workflowStages";
import "./studioTour.css";

const slides = [
  ["Describe the idea", "Start with the goal, then add a few details that matter to you."],
  ["Follow the five agents", "Research and architecture start together. Each agent leaves an output you can inspect."],
  ["See the code in action", "In Studio, edit a file and check the result in the live frontend preview."],
  ["Review and share", "Approve the change, save a version and publish the frontend when you’re ready."],
];
const outputs = ["Timer controls", "Component plan", "Timer.jsx", "Test plan", "Setup guide"];

function Sample({ step }: { step: number }) {
  if (step === 0) return (
    <div className="tour-brief">
      <strong><LuTimer /> Focus timer</strong>
      <p>Build a 25-minute focus timer with a dark screen, a circular clock and controls to pause or reset the session.</p>
    </div>
  );
  if (step === 1) return (
    <ol className="tour-agents">
      {stages.map(({ name, Icon }, index) => (
        <li key={name}>
          <Icon />{name}<span>{outputs[index]}</span><LuCheck aria-label="Complete" />
        </li>
      ))}
    </ol>
  );
  return (
    <div className="tour-split">
      {step === 2 ? (
        <div>
          <strong><LuCodeXml /> Timer.jsx</strong>
          <code>
            <span>const</span> minutes = <b>25</b><br />
            <span>return</span> (<br />
            {"  <"}<b>Clock</b><br />
            {"    "}start=&#123;minutes&#125;<br />
            {"  />"}<br />)
          </code>
        </div>
      ) : (
        <div>
          <strong><LuCheck /> Change reviewed</strong>
          <code className="tour-diff">
            <del>− Focus timer</del>
            <ins>+ Deep focus</ins>
          </code>
          <small><LuGlobe /> Published · v2</small>
        </div>
      )}
      <div className="tour-clock">
        <span>{step === 2 ? "Focus timer" : "Deep focus"}</span>
        <b>25:00</b>
      </div>
    </div>
  );
}

export default function StudioTour({ onClose }: { onClose: () => void }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const last = step === slides.length - 1;
  const Action = last ? LuRotateCcw : playing ? LuPause : LuPlay;
  const action = last ? "Replay" : playing ? "Pause" : "Play";

  useEffect(() => {
    const element = modal.current!;
    element.showModal();
    const pause = () => setPlaying(false);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change", pause);
    document.addEventListener("visibilitychange", pause);
    return () => {
      motion.removeEventListener("change", pause);
      document.removeEventListener("visibilitychange", pause);
      element.close();
    };
  }, []);

  useEffect(() => {
    if (!playing || last) return;
    const timer = window.setTimeout(() => setStep(step + 1), 6000);
    return () => window.clearTimeout(timer);
  }, [playing, step, last]);

  function select(index: number) {
    setPlaying(false);
    setStep(index);
  }

  return (
    <dialog className="cf-tour" aria-label="CodeForge demo" ref={modal}
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="tour-head">
        <span>Sample project</span>
        <button type="button" aria-label="Close demo" onClick={onClose}><LuX /></button>
      </div>
      <div className="tour-body" key={step} aria-live={playing && !last ? "off" : "polite"}>
        <h2>{slides[step][0]}</h2>
        <p>{slides[step][1]}</p>
        <div className="tour-stage"><Sample step={step} /></div>
      </div>
      <div className="tour-controls">
        <button type="button" onClick={() => {
          if (last) setStep(0);
          setPlaying(last || !playing);
        }}><Action /> {action}</button>
        <span>{step + 1} / {slides.length}</span>
        <button type="button" aria-label="Previous step" disabled={!step} onClick={() => select(step - 1)}>
          <LuArrowLeft />
        </button>
        <button type="button" aria-label="Next step" disabled={last} onClick={() => select(step + 1)}>
          <LuArrowRight />
        </button>
      </div>
    </dialog>
  );
}
