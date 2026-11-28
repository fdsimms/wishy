import { useEffect, useRef, useState } from "react";
import { api, errorText } from "../api.ts";
import { go } from "../route.ts";
import { filledIn } from "../ui.tsx";

/**
 * Email in, then a link or a 6-digit code back. With `token`, it's the link from an email:
 * it signs in straight away and goes to the shared list, if the link was an invite.
 */
export function SignIn({ token, listId, onSignedIn }: { token?: string; listId?: string; onSignedIn: () => void }) {
  const [step, setStep] = useState<"email" | "code" | "linking">(token ? "linking" : "email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const used = useRef(false);

  useEffect(() => {
    // StrictMode runs effects twice in development; a link only works once.
    if (!token || used.current) return;
    used.current = true;
    api("POST", "/api/auth/verify", { token })
      // Leaving the sign-in route makes App load the signed-in person.
      .then(() => go(listId ? `list/${listId}` : ""))
      .catch((e) => {
        setError(errorText(e));
        setStep("email");
      });
  }, [token, listId]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("POST", "/api/auth/start", { email });
      setStep("code");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) {
      setError("The code is 6 numbers. You'll find it in the newest email from Wishy.");
      document.getElementById("signin-code")?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("POST", "/api/auth/verify", { email, code });
      go("");
      onSignedIn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (step === "linking") return <p className="empty center">Signing you in…</p>;

  return (
    <div className="center">
      <h1 style={{ color: "var(--berry)" }}>Wishy</h1>
      {step === "email" ? (
        <form className="stack" onSubmit={send}>
          <p style={{ margin: 0 }}>Wishlists for family and friends. Enter your email and we'll send you a sign-in link.</p>
          <div className="field">
            <label htmlFor="signin-email">Email</label>
            <input id="signin-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn primary full" disabled={busy}>
            {busy ? "Sending…" : "Send sign-in link"}
          </button>
          <p className="hint">Wishy is invite-only. If nobody has shared a list with this address yet, no email is sent.</p>
        </form>
      ) : (
        <form className="stack" onSubmit={verify}>
          <p style={{ margin: 0 }}>
            If {email} has an account, we've sent it a link. Open it on this device, or type the 6-digit code from the email here.
          </p>
          <div className="field">
            <label htmlFor="signin-code">Code</label>
            <input id="signin-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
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

export function NamePrompt({ suggested, onDone }: { suggested?: string; onDone: () => void }) {
  const [name, setName] = useState(suggested ?? "");
  const [error, setError] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(name, "your-name", "Type the name people should see.", setError)) return;
    try {
      await api("PATCH", "/api/me", { name });
      onDone();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <form className="center" onSubmit={save}>
      <h1>Welcome to Wishy</h1>
      <div className="field">
        <label htmlFor="your-name">What should people call you?</label>
        <input id="your-name" autoComplete="given-name" placeholder="e.g. Mum, or Frankie" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      {error && <p className="error">{error}</p>}
      <button className="btn primary full">
        Continue
      </button>
    </form>
  );
}
