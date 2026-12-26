import { useLayoutEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LuArrowLeft, LuArrowRight, LuEye, LuEyeOff } from "react-icons/lu";
import { Brand } from "../components/Brand";
import AppearanceButton from "../components/AppearanceButton";
import api, { apiError, sessionExpired, signIn } from "../services/api";

function PipelineArt() {
  return (
    <aside className="art">
      <div className="art-heading">
        <span className="eyebrow">Multi-agent workspace</span>
        <h2>
          From project brief
          <br />
          to code and docs.
        </h2>
      </div>
      <svg
        viewBox="0 0 640 520"
        role="img"
        aria-label="Research, architecture, coding, testing and documentation agents"
      >
        <defs>
          <pattern id="mesh" width="35" height="20" patternUnits="userSpaceOnUse">
            <path
              d="M0 0 35 20M0 20 35 0"
              stroke="currentColor"
              strokeOpacity=".26"
              strokeWidth=".75"
            />
          </pattern>
          <pattern id="lines" width="4" height="4" patternUnits="userSpaceOnUse">
            <path d="M2 0V4" stroke="#092c23" strokeOpacity=".4" />
          </pattern>
          <path
            id="face"
            d="M-159 -6 -10 -91 Q0 -97 10 -91 L159 -6 Q170 0 159 6 L10 91 Q0 97 -10 91 L-159 6 Q-170 0 -159 -6Z"
          />
          <path
            id="side"
            d="M-164 0 V10 Q-164 13 -159 16 L-10 101 Q0 107 10 101 L159 16 Q164 13 164 10 V0Z"
          />
        </defs>
        <g transform="translate(320 260)" fill="none" strokeWidth="1">
          <path
            stroke="#7caa94"
            strokeDasharray="3 6"
            d="M-165 -195V195M165 -195V195M0 -252V252M-275 -158 275 158M-275 158 275 -158"
          />
          {["Documentation", "Testing", "Coding", "Architecture", "Research"].map((name, i) => {
            const tone = ["#699b83", "#86c9a3", "#d4ff96", "#a2d3b2", "#c1e9c2"][i];
            const side = i % 2 ? 1 : -1;
            return (
              <g key={name} transform={`translate(0 ${(2 - i) * 69})`} color={tone} stroke={tone}>
                <use href="#side" fill={i === 2 ? "#a4d966" : "#214c3e"} />
                <use href="#side" fill="url(#lines)" />
                <use href="#face" fill={i === 2 ? "#d4ff96" : "#123a2f"} />
                <use href="#face" fill="url(#mesh)" color={i === 2 ? "#325528" : tone} />
                <use
                  href="#face"
                  transform="scale(.8)"
                  stroke={i === 2 ? "#699445" : tone}
                  opacity=".6"
                  strokeWidth="1.5"
                />
                {i === 4 && (
                  <g
                    transform="scale(1 .57)"
                    stroke="#d4ff96"
                    strokeWidth="7"
                    strokeLinejoin="round"
                  >
                    <path fill="#d4ff96" d="M0 -50 50 0 0 50 -50 0Z" />
                    <path d="M-69 0 0 69 69 0" />
                  </g>
                )}
                <path
                  d={`M${side * 158} 5 h${side * 30} l${side * 18} -18 h${side * 86}`}
                  strokeOpacity=".8"
                />
                <circle cx={side * 158} cy="5" r="4" fill={tone} />
                <text
                  x={side * 292}
                  y="-23"
                  textAnchor={side > 0 ? "end" : "start"}
                  fontSize="15"
                  stroke="none"
                  fill="#e2f2e8"
                  fontFamily="var(--mono)"
                >
                  {name}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </aside>
  );
}

export default function Login({ register }: { register: boolean }) {
  const navigate = useNavigate();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    !register && sessionExpired() ? "Your session expired. Sign in again." : "",
  );

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [register]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email")).trim();
    const name = String(fields.get("name")).trim();
    const password = String(fields.get("password"));
    setError("");
    setNotice("");
    if (register && !name) return setError("Enter your name.");
    if (register && new TextEncoder().encode(password).length > 72) {
      return setError("That password exceeds 72 bytes. Try a shorter password.");
    }
    setBusy(true);
    try {
      if (register) {
        await api.post("/auth/register", { name, email, password });
        form.querySelector<HTMLInputElement>("[name=password]")!.value = "";
        navigate("/?auth=signin", { replace: true });
        setVisible(false);
        setNotice("Account created. Sign in to continue.");
      } else {
        const { data } = await api.post<{ access_token: string }>("/auth/login", {
          email,
          password,
        });
        signIn(data.access_token);
      }
    } catch (cause) {
      setError(
        apiError(
          cause,
          register ? "Could not create your account. Try again." : "Could not sign in. Try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth">
      <section className="auth-panel">
        <div className="nav-brand">
          <Link className="auth-home" to="/" aria-label="Back to home" title="Back to home">
            <LuArrowLeft aria-hidden /><Brand />
          </Link>
          <AppearanceButton compact />
        </div>
        <form className="auth-form" onSubmit={submit}>
          <h1>{register ? "Create your account" : "Welcome back"}</h1>
          <p>{register ? "Set up your CodeForge AI workspace." : "Sign in to your workspace."}</p>
          {notice && (
            <div role="status" className="form-info">
              {notice}
            </div>
          )}
          {register && (
            <label>
              Full name
              <input
                name="name"
                placeholder="Your name"
                autoComplete="name"
                required
                maxLength={100}
              />
            </label>
          )}
          <label>
            Email address
            <input
              type="email"
              name="email"
              placeholder="you@example.com"
              autoComplete="email"
              required
              maxLength={254}
            />
          </label>
          <div>
            <label htmlFor="password">Password</label>
            <div className="password-wrap">
              <input
                id="password"
                name="password"
                type={visible ? "text" : "password"}
                placeholder={register ? "At least 8 characters" : "Enter your password"}
                autoComplete={register ? "new-password" : "current-password"}
                required
                minLength={register ? 8 : 1}
                maxLength={register ? 72 : 4096}
              />
              <button
                className="icon-btn"
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <LuEyeOff /> : <LuEye />}
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button className="btn primary" disabled={busy}>
            {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
            <LuArrowRight />
          </button>
          <div className="auth-toggle">
            {register ? "Already have an account?" : "New to CodeForge AI?"}{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                navigate(register ? "/?auth=signin" : "/?auth=register", { replace: true });
                setError("");
                setNotice("");
                setVisible(false);
              }}
            >
              {register ? "Sign in" : "Create account"}
            </button>
          </div>
        </form>
      </section>
      <PipelineArt />
    </main>
  );
}
