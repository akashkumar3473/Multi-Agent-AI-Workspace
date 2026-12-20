import { lazy, Suspense, useSyncExternalStore } from "react";
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import Login from "./pages/Login";
import { getSession, subscribeSession } from "./services/api";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const AIWorkspace = lazy(() => import("./pages/AIWorkspace"));
const Studio = lazy(() => import("./studio/Studio"));
const PublishedSite = lazy(() => import("./studio/PublishedSite"));

function ProjectPage() {
  const [params] = useSearchParams();
  const id = Number(params.get("project"));
  return params.get("view") === "studio" && Number.isSafeInteger(id) && id > 0
    ? <Studio key={id} id={id} />
    : <Dashboard />;
}

export default function App() {
  const site = new URLSearchParams(window.location.search).get("site");
  if (window.location.pathname === "/" && site !== null) {
    return (
      <Suspense fallback={<p className="page-loading" role="status">Opening site…</p>}>
        <PublishedSite slug={site} />
      </Suspense>
    );
  }
  return <PrivateWorkspace />;
}

function PrivateWorkspace() {
  const session = useSyncExternalStore(subscribeSession, getSession);

  return (
    <BrowserRouter>
      <Suspense
        fallback={
          <p className="page-loading" role="status">
            Loading workspace…
          </p>
        }
      >
        {/* Remount private views if another tab changes accounts. */}
        <Routes key={session}>
          <Route path="/" element={session ? <Navigate replace to="/dashboard" /> : <Login />} />
          <Route
            path="/dashboard"
            element={session ? <ProjectPage /> : <Navigate replace to="/" />}
          />
          <Route
            path="/workspace"
            element={session ? <AIWorkspace /> : <Navigate replace to="/" />}
          />
          <Route path="*" element={<Navigate replace to="/" />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
