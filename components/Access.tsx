"use client";
import { ArrowRight } from "lucide-react";
import { memo, useEffect, useState, type ReactNode } from "react";

import { authHeaders, guest } from "../lib/guest";
import "./access.css";

const Filaments = memo(function Filaments() {
  return (
    <svg className="gate-art" viewBox="-360 -220 720 440" aria-hidden="true">
      <defs>
        <linearGradient id="thread" x2="1" y2=".28">
          {[
            "#2850ff",
            "#558aff",
            "#cceaff",
            "#137cff",
            "#174bff",
            "#74c3ff",
            "#327aff",
          ].map((color, i) => (
            <stop key={color} offset={i / 6} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <g transform="rotate(-17)" fill="none" stroke="url(#thread)">
        {Array.from({ length: 76 }, (_, i) => {
          const a = (i / 75) * 2 - 1;
          const d = Array.from({ length: 181 }, (_, j) => {
            const t = (j * Math.PI) / 90;
            const x = 260 * Math.sin(t) + a * 42 * Math.sin(3 * t + 0.65);
            const y = 113 * Math.sin(2 * t) + a * 49 * Math.cos(t + 0.3);
            return (j ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
          }).join("");
          return (
            <g key={i}>
              <path
                d={d}
                strokeWidth={i % 15 === 0 ? 1.5 : 0.85}
                opacity={0.72 + 0.25 * a}
              />
              {i % 4 === 0 && (
                <path
                  className="gate-stream"
                  d={d}
                  pathLength="100"
                  strokeDasharray="4 96"
                  strokeWidth={1.25}
                  strokeLinecap="round"
                  stroke="#e2f6ff"
                  opacity=".8"
                  style={{ animationDelay: -i * 0.13 + "s" }}
                />
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
});
async function connect(asGuest: boolean) {
  const response = await fetch("/api/generate", {
    headers: await authHeaders(asGuest),
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  if (response.status === 403 || response.status === 401) return false;
  if (!response.ok) throw Error("Session unavailable");
  const { models, freeAccount } = await response.json();
  if (asGuest || freeAccount) {
    if (!Array.isArray(models)) throw Error("Model discovery failed");
    guest.auto = models.includes("Auto cloud");
    if (!asGuest) {
      guest.signedIn = true;
      guest.active = true;
    }
  }
  return true;
}
async function authorized() {
  const { db } = await import("../lib/host");
  const { data } = await db().auth.getSession();
  return !!data.session && connect(false);
}

export default function Access({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState<"session" | "owner" | "guest" | null>(
    "session",
  );
  const busy = pending !== null;
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false);
  const [invalid, setInvalid] = useState({ email: "", password: "" });
  async function enterGuest() {
    if (busy) return;
    setError("");
    setInvalid({ email: "", password: "" });
    setPending("guest");
    try {
      guest.auto = false;
      await connect(true);
    } catch {
      // The browser workspace does not require the cloud service.
    }
    guest.active = true;
    try {
      sessionStorage.setItem("omni.free.tab", "1");
    } catch {}
    setReady(true);
    setPending(null);
  }
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      live = false;
      setPending(null);
      setError(
        "Session check timed out. Sign in again or open a free workspace.",
      );
    }, 8000);
    let resume = false;
    try {
      resume = sessionStorage.getItem("omni.free.tab") === "1";
    } catch {}
    (resume ? connect(true).catch(() => false) : authorized())
      .then((ok) => {
        if (!live) return;
        if (resume) guest.active = true;
        setReady(resume || ok);
      })
      .catch(() => {
        if (live)
          setError("Couldn’t check your session. Try signing in again.");
      })
      .finally(() => {
        clearTimeout(timer);
        if (live) setPending(null);
      });
    return () => {
      clearTimeout(timer);
      live = false;
    };
  }, []);
  if (ready) return children;
  return (
    <main className="air-gate">
      <section className="gate-stage">
        <div className="gate-brand">OmniCanvas</div>
        <Filaments />
        <div className="gate-caption">
          One infinite canvas.
          <small>Turn a prompt into an interactive workspace.</small>
        </div>
      </section>
      <section className="gate-body">
        <form
          noValidate
          aria-busy={busy}
          onInput={(e) => {
            const field = (e.target as HTMLInputElement).name;
            setInvalid((previous) => ({ ...previous, [field]: "" }));
            setError("");
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const email =
              e.currentTarget.querySelector<HTMLInputElement>("#gate-email")!;
            const password =
              e.currentTarget.querySelector<HTMLInputElement>("#gate-pass")!;
            const issues = {
              email: !email.value.trim()
                ? "Enter your email."
                : email.validity.typeMismatch
                  ? "Enter a valid email address."
                  : "",
              password: password.value ? "" : "Enter your password.",
            };
            setInvalid(issues);
            if (issues.email || issues.password) {
              (issues.email ? email : password).focus();
              return;
            }
            const form = new FormData(e.currentTarget);
            setPending("owner");
            setError("");
            try {
              const { db } = await import("../lib/host");
              const result = await db().auth.signInWithPassword({
                email: String(form.get("email")).trim(),
                password: String(form.get("password")),
              });
              if (result.error)
                setError(
                  result.error.status === 429
                    ? "Too many attempts. Wait a few minutes and try again."
                    : !result.error.status || result.error.status >= 500
                      ? "Sign-in is unavailable. Check your connection and try again."
                      : "Couldn’t sign in. Check your email and password.",
                );
              else if (await authorized()) setReady(true);
              else setError("This account doesn’t have workspace access.");
            } catch {
              setError("Connection interrupted. Please try again.");
            } finally {
              setPending(null);
            }
          }}
        >
          <h1>Open your canvas</h1>
          <p>Sign in with your account or start for free.</p>
          <label htmlFor="gate-email">Email</label>
          <input
            id="gate-email"
            readOnly={busy}
            aria-invalid={!!invalid.email}
            aria-describedby={invalid.email ? "email-error" : undefined}
            name="email"
            type="email"
            placeholder="you@example.com"
            autoComplete="username"
            required
          />
          {invalid.email && (
            <div role="alert" id="email-error">
              {invalid.email}
            </div>
          )}
          <label htmlFor="gate-pass">Password</label>
          <div className="gate-pass">
            <input
              id="gate-pass"
              readOnly={busy}
              aria-invalid={!!invalid.password}
              aria-describedby={invalid.password ? "pass-error" : undefined}
              name="password"
              type={visible ? "text" : "password"}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => setVisible(!visible)}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
                <circle cx="12" cy="12" r="3" />
                {visible && <path d="M3 3L21 21" />}
              </svg>
            </button>
          </div>
          {invalid.password && (
            <div role="alert" id="pass-error">
              {invalid.password}
            </div>
          )}
          {error && <div role="alert">{error}</div>}
          <button className="gate-login" disabled={busy}>
            {pending === "session"
              ? "Checking session…"
              : pending === "owner"
                ? "Connecting…"
                : "Sign in"}{" "}
            <ArrowRight size={18} strokeWidth={1.5} aria-hidden />
          </button>
          <div className="gate-or">or</div>
          <button
            type="button"
            className="gate-guest"
            disabled={busy}
            onClick={enterGuest}
          >
            {pending === "guest" ? "Opening workspace…" : "Open free workspace"}
          </button>
          <noscript>Enable JavaScript to open the interactive canvas.</noscript>
          <small>
            Free workspaces stay in this browser. If cloud access fails, local
            tools open instead. Up to 6 AI requests or research searches per
            network each day, subject to shared limits. Gemini or Groq receives
            AI prompts and selected layouts. Auto cloud sends public searches to
            Monid and TinyFish. Keep private details out of searches.
          </small>
        </form>
      </section>
    </main>
  );
}
