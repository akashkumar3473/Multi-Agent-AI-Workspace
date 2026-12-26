import { lazy, Suspense, useSyncExternalStore } from "react";
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import Login from "./pages/Login";
import { getSession, sessionExpired, subscribeSession } from "./services/api";

const Landing = lazy(() => import("./pages/Landing"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const AIWorkspace = lazy(() => import("./pages/AIWorkspace"));
const Studio = lazy(() => import("./studio/Studio"));
const PublishedSite = lazy(() => import("./studio/PublishedSite"));

function PublicPage() {
  // Render serves the app at a fixed set of paths. Query links also work on refresh.
  const [params] = useSearchParams();
  const mode = params.get("auth");
  if (mode === "signin" || mode === "register") return <Login register={mode === "register"} />;
  return <Landing />;
}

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
  const signedOut = <Navigate replace to={sessionExpired() ? "/?auth=signin" : "/"} />;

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
          <Route path="/" element={session ? <Navigate replace to="/dashboard" /> : <PublicPage />} />
          <Route
            path="/dashboard"
            element={session ? <ProjectPage /> : signedOut}
          />
          <Route
            path="/workspace"
            element={session ? <AIWorkspace /> : signedOut}
          />
          <Route path="*" element={<Navigate replace to="/" />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
