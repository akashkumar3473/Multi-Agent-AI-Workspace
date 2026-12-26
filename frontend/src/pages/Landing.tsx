import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  LuArrowLeft, LuArrowRight, LuArrowUpRight, LuCheck, LuChevronDown, LuCodeXml,
  LuFileClock, LuGitBranch, LuMenu, LuMessageSquareCode, LuPanelsTopLeft,
  LuPlay, LuPlus, LuSparkles, LuX,
} from "react-icons/lu";
import { Brand } from "../components/Brand";
import { stages } from "../components/workflowStages";
import ForgeArt from "./ForgeArt";
import StudioTour from "./StudioTour";
import "./landing.css";

const navigation = [
  ["home", "Home"], ["features", "Features"], ["how-it-works", "How it works"], ["faq", "FAQ"],
] as const;

const slides = [
  {
    title: "From idea to", highlight: "working code.",
    body: "Describe your project. Five AI agents work together to plan, build, and document it in one workspace.",
  },
  {
    title: "Edit the code.", highlight: "See it live.",
    body: "Explore your files, preview changes as you type, and ask AI to help fix errors across your project.",
  },
  {
    title: "Ready to share", highlight: "your build?",
    body: "Save a version, push your work to GitHub, or publish the frontend with a link anyone can open.",
  },
];

const steps = [
  ["Describe your project", "Type your idea, dictate it, or attach a text brief. Review the details before you start the workflow."],
  ["Follow the agents", "Research and architecture run together. Then the agents write code, draft a test plan, and prepare documentation."],
  ["Try it in Studio", "Run the frontend preview, check the console, and review suggested fixes. Save a version when you’re happy with it."],
  ["Share when you’re ready", "Download a ZIP, push a new branch to GitHub, or publish a frontend preview with a shareable link."],
];

const questions = [
  ["Can I try CodeForge AI for free?", "Yes. Create an account to use the workspace. The dashboard shows how many AI requests you have left today. Retries and requests to backup providers also count toward that limit."],
  ["What can I build and preview?", "Try a portfolio, a task tracker, or a small React app. Studio can preview HTML, CSS, JavaScript, and supported React projects in an isolated browser frame. Backend services and external network calls won’t run in the preview."],
  ["Does the AI change my files automatically?", "You review suggested edits and decide whether to apply them. Save your files to create a version you can return to later."],
  ["Can I keep a project private?", "Your workspace requires sign-in. You choose when to publish a public frontend or push files to GitHub. AI features send relevant project content to the configured providers, so leave out passwords and API keys."],
  ["Do I need a GitHub account?", "Only if you want to push to GitHub. You can create projects, preview them, and download your files without connecting a repository."],
];

function Header() {
  const [menu, setMenu] = useState(false);
  const [current, setCurrent] = useState("home");
  const button = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    const sections = navigation.map(([id]) => document.getElementById(id)!);
    function track() {
      const top = Math.min(220, window.innerHeight * .35);
      const visible = sections.filter(section => section.getBoundingClientRect().top <= top);
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      setCurrent(bottom ? "faq" : visible.at(-1)?.id ?? "home");
    }
    const anchor = sections.find(section => "#" + section.id === location.hash);
    if (anchor) anchor.scrollIntoView({ behavior: "instant" });
    track();
    window.addEventListener("scroll", track, { passive: true });
    window.addEventListener("resize", track);
    return () => {
      window.removeEventListener("scroll", track);
      window.removeEventListener("resize", track);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    function dismiss(e: Event) {
      if (!header.current?.contains(e.target as Node)) setMenu(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenu(false);
        button.current?.focus();
      }
    }
    const close = () => setMenu(false);
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  return (
    <header ref={header} className="cf-header">
      <div className="cf-wrap cf-nav">
        <a href="#home" aria-label="CodeForge AI home" onClick={() => setMenu(false)}><Brand /></a>
        <button type="button" ref={button} className="cf-menu-toggle" aria-label={menu ? "Close menu" : "Open menu"}
          aria-controls="cf-links" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          {menu ? <LuX /> : <LuMenu />}
        </button>
        <nav id="cf-links" aria-label="Main navigation" data-open={menu}>
          {navigation.map(([id, title]) => (
            <a key={id} href={"#" + id} aria-current={id === current ? "location" : undefined}
              onClick={() => setMenu(false)}>{title}</a>
          ))}
          <Link className="cf-register-mobile" to="/?auth=register">Get started <LuArrowUpRight aria-hidden /></Link>
        </nav>
        <div className="cf-account">
          <Link to="/?auth=signin">Sign in</Link>
          <Link className="cf-cta" to="/?auth=register">Get started <LuArrowUpRight aria-hidden /></Link>
        </div>
      </div>
    </header>
  );
}

function Hero({ watch }: { watch: () => void }) {
  const [slide, setSlide] = useState(0);
  const { title, highlight } = slides[slide];
  function cycle(direction: number) {
    setSlide(i => (i + direction + slides.length) % slides.length);
  }
  return (
    <section className="cf-hero" id="home" aria-label="CodeForge AI overview" aria-roledescription="carousel">
      <div className="cf-wrap cf-hero-content">
        <div className="cf-intro">
          <p className="cf-kicker"><LuSparkles aria-hidden /> Multi-agent AI workspace</p>
          <div aria-live="polite" aria-atomic="true">
            <div key={slide} className="cf-slide">
              <h1>{title} <span>{highlight}</span></h1>
              <div className="cf-captions">
                {slides.map((item, index) => <p key={item.title} aria-hidden={slide !== index}>{item.body}</p>)}
              </div>
            </div>
          </div>
          <div className="cf-actions">
            <Link className="cf-cta" to="/?auth=register">Start building <LuArrowRight aria-hidden /></Link>
            <button className="cf-secondary" onClick={watch}><LuPlay aria-hidden />Watch demo</button>
          </div>
        </div>
        <div className="cf-scene" aria-hidden="true">
          <ForgeArt slide={slide} />
        </div>
        <div className="cf-slider" role="group" aria-label="Slideshow controls" onKeyDown={e => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            cycle(e.key === "ArrowRight" ? 1 : -1);
          }
        }}>
          <button aria-label="Previous slide" onClick={() => cycle(-1)}><LuArrowLeft /></button>
          <button aria-label="Next slide" onClick={() => cycle(1)}><LuArrowRight /></button>
          <span>0{slide + 1}</span>
          <span className="cf-track" aria-hidden><i style={{ transform: "translateX(" + slide * 100 + "%)" }} /></span>
          <span>0{slides.length}</span>
        </div>
      </div>
    </section>
  );
}

function Agents() {
  const [selected, select] = useState<number>();
  return (
    <section className="cf-agents" aria-label="Meet the five agents">
      <div className="cf-wrap">
        <div className="cf-team">
          {stages.map(({ name, Icon }, i) =>
            <button key={name} aria-expanded={selected === i} aria-controls="cf-role"
              onClick={() => select(selected === i ? undefined : i)}>
              <Icon aria-hidden />{name}<LuChevronDown aria-hidden />
            </button>)}
        </div>
        <div id="cf-role" hidden={selected === undefined} aria-live="polite">
          {selected !== undefined && <p><strong>{stages[selected].agent}</strong> {stages[selected].detail}</p>}
        </div>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="cf-wrap cf-section" aria-labelledby="cf-feature-title">
      <p className="cf-label">Features</p>
      <h2 id="cf-feature-title">One place to build and refine.</h2>
      <div className="cf-features">
        <article className="cf-feature-studio">
          <LuPanelsTopLeft aria-hidden /><h3>Code and live preview</h3>
          <p>Edit a file and see the result beside it. Switch between desktop, tablet, and phone widths as you work.</p>
          <div className="cf-editor" aria-hidden>
            <div><LuCodeXml /> App.jsx</div><div><i /> Live preview</div>
            <pre><b>function</b> <em>Focus</em>() {"{"}{"\n"}  <b>return</b> ({"\n"}    &lt;<em>Timer</em>{"\n"}      minutes={"{"}25{"}"}{"\n"}    /&gt;{"\n"}  ){"\n"}{"}"}</pre>
            <div className="cf-timer"><span>25:00</span></div>
          </div>
        </article>
        <article>
          <LuMessageSquareCode aria-hidden /><h3>Project-aware AI</h3>
          <p>Ask questions about your files, request a review, or get a suggested fix across several files.</p>
          <div className="cf-patch" aria-hidden>
            <div><LuSparkles /> Suggested change</div>
            <code>− &nbsp;setTime(time - 1)</code><code>+ &nbsp;setTime(t =&gt; t - 1)</code>
          </div>
        </article>
        <article>
          <LuFileClock aria-hidden /><h3>Version history</h3>
          <p>Compare saved versions, restore a previous one, or undo an AI edit while protecting your other changes.</p>
        </article>
        <article>
          <LuGitBranch aria-hidden /><h3>GitHub and publishing</h3>
          <p>Review a push to a new GitHub branch, export the source, or publish the frontend with a shareable link.</p>
        </article>
      </div>
    </section>
  );
}

function Guide() {
  return (
    <section id="how-it-works" className="cf-guide">
      <div className="cf-wrap cf-section cf-columns">
        <div>
          <p className="cf-label">How it works</p>
          <h2>From a brief to a live preview.</h2>
        </div>
        <ol>
          {steps.map(([title, description], i) => (
            <li key={title}>
              <span aria-hidden>{i === steps.length - 1 ? <LuCheck /> : "0" + (i+1)}</span>
              <div><h3>{title}</h3><p>{description}</p></div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export default function Landing() {
  const [demo, setDemo] = useState(false);
  return (
    <div className="cf-landing">
      <a className="cf-skip" href="#home">Skip to content</a>
      <Header />
      <main>
        <Hero watch={() => setDemo(true)} />
        <Agents />
        <Features />
        <Guide />
        <section id="faq" className="cf-wrap cf-section cf-columns" aria-labelledby="cf-questions">
          <div><p className="cf-label">FAQ</p><h2 id="cf-questions">Common questions</h2></div>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}<LuPlus aria-hidden /></summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="cf-end">
          <div className="cf-wrap">
            <h2>What will you build?</h2>
            <Link className="cf-cta" to="/?auth=register">Start building <LuArrowRight aria-hidden /></Link>
          </div>
        </section>
      </main>
      <footer className="cf-wrap cf-footer">
        <a href="#home" aria-label="CodeForge AI home"><Brand /></a>
        <a href="#features">Features</a><a href="#how-it-works">How it works</a>
        <a href="#faq">FAQ</a><Link to="/?auth=signin">Sign in</Link>
      </footer>
      {demo && <StudioTour onClose={() => setDemo(false)} />}
    </div>
  );
}
