"use client";
import { useState, useEffect, type ReactNode } from "react";
import { db, headers } from "../lib/host";
export default function Access({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false),
    [notice, setNotice] = useState("Checking access…");
  useEffect(() => {
    let live = true;
    async function check() {
      try {
        const res = await fetch("/api/generate", { headers: await headers() });
        if (!res.ok) throw Error();
        if (live) setReady(true);
      } catch {
        if (live) setNotice("Sign in with the invited owner account.");
      }
    }
    void check();
    return () => {
      live = false;
    };
  }, []);
  if (ready) return children;
  return (
    <main
      style={{
        display: "grid",
        placeItems: "center",
        minHeight: "100dvh",
        background: "var(--surface)",
        color: "var(--ink)",
      }}
    >
      <form
        className="drawer-section doc"
        style={{ width: "min(90vw,340px)", display: "grid", gap: 16 }}
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setNotice("Signing in…");
          const { error } = await db().auth.signInWithPassword({
            email: String(form.get("email")),
            password: String(form.get("password")),
          });
          if (error) {
            setNotice("Sign-in failed. Check your credentials.");
            return;
          }
          const res = await fetch("/api/generate", {
            headers: await headers(),
          }).catch(() => null);
          if (res?.ok) setReady(true);
          else setNotice("Account unavailable or access denied.");
        }}
      >
        <h1>OmniCanvas</h1>
        <p role="status">{notice}</p>
        <label>
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <button type="submit" className="entry">
          Sign in
        </button>
        <button
          type="button"
          className="entry"
          onClick={async () => {
            const { error } = await db().auth.signInWithOAuth({
              provider: "google",
              options: { redirectTo: location.origin },
            });
            if (error) setNotice("Google sign-in unavailable.");
          }}
        >
          Continue with Google
        </button>
      </form>
    </main>
  );
}
