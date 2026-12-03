"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, signOut, updateProfile, type User,
} from "firebase/auth";
import { message } from "@/components/api";
import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { firebaseAuth, firebaseAuthEnabled } from "@/lib/firebase/client";

/**
 * Shows a sign-in form until the creator is signed in, when AUTH_MODE=firebase.
 * In the local demo (no Firebase sign-in) it renders the page directly.
 * Christian: restyle freely; the backend only needs the Firebase session.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => firebaseAuthEnabled ? onAuthStateChanged(firebaseAuth(), setUser) : undefined, []);

  if (!firebaseAuthEnabled) return children;
  if (user === undefined) return <p className="muted">Loading…</p>;
  if (user) {
    return <>
      <p className="muted auth-bar">
        Signed in as {user.displayName || user.email}{" "}
        <button type="button" className="back-link" onClick={() => signOut(firebaseAuth())}>Sign out</button>
      </p>
      {children}
    </>;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email"));
    const password = String(fields.get("password"));
    setError("");
    setPending(true);
    try {
      if (mode === "in") {
        await signInWithEmailAndPassword(firebaseAuth(), email, password);
      } else {
        const created = await createUserWithEmailAndPassword(firebaseAuth(), email, password);
        const name = String(fields.get("name") || "").trim();
        if (name) await updateProfile(created.user, { displayName: name });
      }
    } catch (failure) {
      setError(message(failure).replace(/^Firebase: /, ""));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel auth-panel">
      <LogoMark height={28} className="mb-5" />
      <h2 className="font-display !text-[1.75rem] !font-normal !tracking-[-0.01em]">{mode === "in" ? "Sign in to Atelier" : "Create your account"}</h2>
      <p className="muted -mt-1 mb-5 text-sm">{mode === "in" ? "Welcome back to the workshop." : "Your story, your style. We handle the production."}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <form onSubmit={submit} className="form-stack">
        {mode === "up" && <label>Name<input name="name" autoComplete="name" maxLength={80} /></label>}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required minLength={6}
          autoComplete={mode === "in" ? "current-password" : "new-password"} /></label>
        <Button disabled={pending} className="w-full">{mode === "in" ? "Sign in" : "Create account"}</Button>
      </form>
      <button type="button" className="back-link" onClick={() => setMode(mode === "in" ? "up" : "in")}>
        {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
      </button>
    </section>
  );
}
