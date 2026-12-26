import { useEffect, useSyncExternalStore, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  LuChartNoAxesColumn,
  LuFiles,
  LuFolderKanban,
  LuLogOut,
  LuMenu,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuMessagesSquare,
  LuSearch, LuPlus, LuCodeXml,
  LuX,
} from "react-icons/lu";
import { signOut } from "../services/api";
import { Brand, Mark } from "./Brand";
import AppearanceButton from "./AppearanceButton";
import { openStudio, type Project } from "../services/projects";

const links = [
  ["projects", "Projects", LuFolderKanban, "/dashboard"],
  ["outputs", "Agent outputs", LuFiles, "/dashboard?view=outputs"],
  ["analytics", "Analytics", LuChartNoAxesColumn, "/dashboard?view=analytics"],
  ["chat", "AI workspace", LuMessagesSquare, "/workspace"],
] as const;

const mobile = window.matchMedia("(max-width: 820px)");
function onResize(update: () => void) {
  mobile.addEventListener("change", update);
  return () => mobile.removeEventListener("change", update);
}

type Commands = { projects?: Project[]; onCreate?: () => void };

function CommandMenu({ projects = [], onCreate, compact }: Commands & {compact: boolean}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const matches = (title: string) => title.toLowerCase().includes(value.trim().toLowerCase());
  function open() {
    if (document.querySelector("dialog[open]")) return;
    dialog.current?.showModal();
    search.current?.focus();
  }
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const destinations = links.filter(([, name]) => matches(name));
  const create = onCreate && matches("New project");
  const results = projects.filter(p => matches(p.title));
  return <>
    <button className={compact ? "icon-btn quick-find" : "quick-find"} onClick={open}
      title="Quick search (Ctrl+K)" aria-label="Quick search">
      <LuSearch />{!compact && <><span>Quick search</span><kbd>Ctrl K</kbd></>}
    </button>
    <dialog ref={dialog} className="settings-modal command-menu" aria-label="Quick search"
      onClose={() => setValue("")} onClick={e => {
        if (e.target === e.currentTarget) dialog.current?.close();
      }}>
      <div>
        <header>
          <input ref={search} type="search" aria-label="Find a destination"
            placeholder={projects.length ? "Find a project or page…" : "Find a page…"}
            value={value} onChange={e => setValue(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                dialog.current?.close();
              }
              if (e.key === "Enter" && !e.nativeEvent.isComposing)
                dialog.current?.querySelector<HTMLElement>(".destinations > :is(a,button)")?.click();
            }} />
          <button className="icon-btn" onClick={() => dialog.current?.close()} aria-label="Close search"><LuX /></button>
        </header>
        <div className="destinations" onClick={event => {
          if ((event.target as Element).closest("a,button")) dialog.current?.close();
        }}>
          {destinations.map(([id,name,Icon,to]) => <Link key={id} to={to}><Icon />{name}</Link>)}
          {create && <button onClick={onCreate}><LuPlus />New project</button>}
          {results.length > 0 && <h3>Open in Studio</h3>}
          {results.map(p => <button key={p.id} onClick={() => openStudio(p.id)}><LuCodeXml />{p.title}</button>)}
          {!create && !destinations.length && !results.length && <p>No matches found.</p>}
        </div>
      </div>
    </dialog>
  </>;
}

export default function Sidebar({ active, children, projects, onCreate }: Commands & { active: string; children?: ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const compact = useSyncExternalStore(onResize, () => mobile.matches);
  const [folded, setFolded] = useState(() => {
    try { return localStorage.getItem("codeforge.compact") === "yes"; } catch { return false; }
  });
  const collapsed = !compact && folded && active !== "chat";
  const Toggle = collapsed ? LuPanelLeftOpen : LuPanelLeftClose;
  const commands = <CommandMenu compact={compact || collapsed} projects={projects} onCreate={onCreate} />;
  const content = (
    <>
      <div className="nav-brand">
        {collapsed ? <Mark /> : <Brand />}
        {!compact && active !== "chat" && <button className="icon-btn fold"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => {
            setFolded(!folded);
            try { localStorage.setItem("codeforge.compact", !folded ? "yes" : "no"); } catch { /* Local preference only. */ }
          }}><Toggle /></button>}
        <button
          className="icon-btn mobile-only"
          aria-label="Close menu"
          onClick={() => drawer.current?.close()}
        >
          <LuX />
        </button>
      </div>
      {!compact && commands}
      <nav aria-label="Workspace">
        {!collapsed && <p className="nav-label">Workspace</p>}
        {links.map(([id, name, Icon, to]) => (
          <Link key={id} to={to} title={name} aria-label={name} aria-current={id === active ? "page" : undefined}>
            <Icon />
            <span>{name}</span>
          </Link>
        ))}
      </nav>
      {children}
      <div className="side-bottom">
        <AppearanceButton />
        <button className="sign-out" onClick={signOut} aria-label="Sign out" title="Sign out">
          <LuLogOut /><span>Sign out</span>
        </button>
      </div>
    </>
  );
  if (!compact) return <aside className="sidebar" data-folded={collapsed}>{content}</aside>;
  return (
    <>
      <div className="mobile-head mobile-only">
        <Brand />
        {commands}
        <button
          className="icon-btn"
          aria-label="Open menu"
          onClick={() => drawer.current?.showModal()}
        >
          <LuMenu />
        </button>
      </div>
      <nav className="bottom-links" aria-label="Quick navigation">
        {links.map(([id, name, Icon, to], index) => (
          <Link key={id} to={to} aria-current={active === id ? "page" : undefined}
            aria-label={"Go to " + name}><Icon />{["Projects", "Outputs", "Analytics", "Chat"][index]}</Link>
        ))}
      </nav>
      <dialog
        className="drawer"
        aria-label="Menu"
        ref={drawer}
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).closest("a, .chat-history button"))
            drawer.current?.close();
        }}
      >
        <div className="sidebar">{content}</div>
      </dialog>
    </>
  );
}
