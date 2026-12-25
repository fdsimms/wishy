import { useEffect, useRef, useState, type ReactNode } from "react";
import { wrappingOf, type PaperId } from "../../../shared/papers.ts";
import type { Me } from "../../../shared/types.ts";
import { api, ApiError, errorText } from "../api.ts";
import { NameTag, PaperFill } from "../papers.tsx";
import { go, parse } from "../route.ts";
import { SlowNote, filledIn, useTitle } from "../ui.tsx";

/** A sheet of paper with a name on its tag, at the top of the sign-in and name screens. */
function PaperHead({ paper, name }: { paper: PaperId; name: ReactNode }) {
  return (
    <div className="welcomehead">
      <PaperFill paper={paper} />
      <NameTag size="lg">{name}</NameTag>
    </div>
  );
}

/** Remembers that this sign-in was by email, so App offers to set a password once (see PasswordSheet). */
function signedInByEmail() {
  try {
    sessionStorage.setItem("wishy-signed-in-by-email", "1");
  } catch {}
}

/**
 * Email in and then a link or a 6-digit code back, or email and password for someone who set one. It opens on the
 * link, since most people have no password. With `token`, it's the link from an email:
 * it signs in straight away and goes to the shared list, if the link was an invite, or back to the Connect page or a plan if it was sent from there.
 */
export function SignIn({ token, listId, next, onSignedIn }: { token?: string; listId?: string; next?: string; onSignedIn: () => void }) {
  const [step, setStep] = useState<"password" | "email" | "code" | "linking">(token ? "linking" : "email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const used = useRef(false);
  useTitle("Sign in");

  useEffect(() => {
    // StrictMode runs effects twice in development; a link only works once.
    if (!token || used.current) return;
    used.current = true;
    const to = next ?? (listId ? `list/${listId}` : "");
    api("POST", "/api/auth/verify", { token })
      // Leaving the sign-in route makes App load the signed-in person.
      .then(() => {
        signedInByEmail();
        go(to);
      })
      .catch((e) => {
        const failed = () => {
          setError(errorText(e));
          setStep("email");
        };
        // People open the same invitation again to get back to what it's for. It's used up, but they're still signed in here.
        if (to && e instanceof ApiError && e.status) api("GET", "/api/me").then(() => go(to), failed);
        else failed();
      });
  }, [token, listId, next]);

  const send = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      // On the Connect page, a plan or its link, the link in the email goes back to it. So does one asked for after an invitation's own ran out.
      const here = ["connect", "join", "plan"].includes(parse(location.hash).name) ? location.hash.replace(/^#\/?/, "") : next;
      await api("POST", "/api/auth/start", { email, next: here });
      setStep("code");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const signInWithPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("POST", "/api/auth/password", { email, password });
      if (parse(location.hash).name === "signin") go(next ?? "");
      onSignedIn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const forgot = (e: React.MouseEvent) => {
    if (!email.trim()) {
      setError("Type your email first, and we'll send you a sign-in link.");
      document.getElementById("signin-email")?.focus();
      return;
    }
    send(e);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) {
      setError("The code has 6 digits. You'll find it in the newest email from Wishy.");
      document.getElementById("signin-code")?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("POST", "/api/auth/verify", { email, code });
      signedInByEmail();
      // Stay on the page you were opening (a shared list, the Connect page); only a sign-in link's own page is left.
      if (parse(location.hash).name === "signin") go(next ?? "");
      onSignedIn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (step === "linking")
    return (
      <div className="welcome" role="status">
        <PaperHead paper="stars" name="Wishy" />
        <h1>{listId ? "Opening your invite…" : "Signing you in…"}</h1>
        <SlowNote />
      </div>
    );

  return (
    <div className="welcome">
      <PaperHead paper="stars" name="Wishy" />
      <div className="stack">
        <h1>{step === "code" ? "Check your email" : "Sign in"}</h1>
        <p className="lede">{step === "code" ? `If ${email} has an account, we just sent it a sign-in link. Open it on this device, or type the 6-digit code from the email below.` : "Wishlists for family and friends, with gifts kept a surprise."}</p>
      </div>
      {step === "password" ? (
        <form key="password" onSubmit={signInWithPassword}>
          <div className="field">
            <label htmlFor="signin-email">Email</label>
            <input id="signin-email" type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="signin-password">Password</label>
            <input id="signin-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn primary full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <button type="button" className="btn full" onClick={() => setStep("email")}>
            Email me a sign-in link instead
          </button>
          <button type="button" className="btn ghost" disabled={busy} onClick={forgot}>
            Forgot password?
          </button>
          <p className="hint">Wishy is invite-only. If no one has shared a list with this address yet, we won't send an email.</p>
        </form>
      ) : step === "email" ? (
        <form key="email" onSubmit={send}>
          <div className="field">
            <label htmlFor="signin-email">Your email</label>
            <input id="signin-email" type="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn primary full" disabled={busy}>
            {busy ? "Sending…" : "Email me a sign-in link"}
          </button>
          <button type="button" className="btn ghost" onClick={() => setStep("password")}>
            Sign in with a password
          </button>
          <p className="hint">Wishy is invite-only. If no one has shared a list with this address yet, we won't send an email.</p>
        </form>
      ) : (
        <form key="code" onSubmit={verify}>
          <div className="field">
            <label htmlFor="signin-code">Code</label>
            <input id="signin-code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn primary full" disabled={busy}>
            Sign in
          </button>
          <button type="button" className="btn ghost" onClick={() => setStep("email")}>
            Use a different email
          </button>
        </form>
      )}
    </div>
  );
}

/** The first sign-in: what to call them, on the tag of the paper they've been given. */
export function NamePrompt({ me, suggested, onDone }: { me: Me; suggested?: string; onDone: () => void }) {
  useTitle("Welcome");
  const [name, setName] = useState(suggested ?? "");
  const [error, setError] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(name, "your-name", "Type a name so people know it's you.", setError)) return;
    try {
      await api("PATCH", "/api/me", { name });
      onDone();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <form className="welcome" onSubmit={save}>
      <PaperHead paper={wrappingOf(me).paper} name={name.trim() || "Your name"} />
      <div className="stack">
        <h1>Welcome to Wishy</h1>
        <p className="lede">This is your wrapping paper. It's on your list and on the gifts people get you, and you can choose another later.</p>
      </div>
      <div className="field">
        <label htmlFor="your-name">What should people call you?</label>
        <input id="your-name" autoComplete="given-name" placeholder="e.g. Mom, or Frankie" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      {error && <p className="error">{error}</p>}
      <button className="btn primary full">Continue</button>
    </form>
  );
}
