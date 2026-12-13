import { useSyncExternalStore, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  LuChartNoAxesColumn,
  LuFiles,
  LuFolderKanban,
  LuLogOut,
  LuMenu,
  LuMessagesSquare,
  LuX,
} from "react-icons/lu";
import { signOut } from "../services/api";
import { Brand } from "./Brand";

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

export default function Sidebar({ active, children }: { active: string; children?: ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const compact = useSyncExternalStore(onResize, () => mobile.matches);
  const content = (
    <>
      <div className="nav-brand">
        <Brand />
        <button
          className="icon-btn mobile-only"
          aria-label="Close menu"
          onClick={() => drawer.current?.close()}
        >
          <LuX />
        </button>
      </div>
      <nav aria-label="Workspace">
        {links.map(([id, name, Icon, to]) => (
          <Link key={id} to={to} aria-current={id === active ? "page" : undefined}>
            <Icon />
            {name}
          </Link>
        ))}
      </nav>
      {children}
      <button className="sign-out" onClick={signOut}>
        <LuLogOut />
        Sign out
      </button>
    </>
  );
  if (!compact) return <aside className="sidebar">{content}</aside>;
  return (
    <>
      <div className="mobile-head mobile-only">
        <Brand />
        <button
          className="icon-btn"
          aria-label="Open menu"
          onClick={() => drawer.current?.showModal()}
        >
          <LuMenu />
        </button>
      </div>
      <dialog
        className="drawer"
        aria-label="Menu"
        ref={drawer}
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).closest("a, button"))
            drawer.current?.close();
        }}
      >
        <div className="sidebar">{content}</div>
      </dialog>
    </>
  );
}
