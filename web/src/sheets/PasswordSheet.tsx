import { useState } from "react";
import { api, errorText } from "../api.ts";
import { Sheet, useMe, useToast } from "../ui.tsx";

/** Set once a person has seen the offer, so signing in by email doesn't ask every time. */
export const PASSWORD_OFFERED = "wishy-password-offered";

export function rememberPasswordOffered() {
  try {
    localStorage.setItem(PASSWORD_OFFERED, "1");
  } catch {}
}

/** True once, right after signing in by email, for someone with no password who hasn't answered the offer before. */
export function shouldOfferPassword(hasPassword: boolean): boolean {
  try {
    const fresh = sessionStorage.getItem("wishy-signed-in-by-email") === "1";
    sessionStorage.removeItem("wishy-signed-in-by-email");
    return fresh && !hasPassword && localStorage.getItem(PASSWORD_OFFERED) !== "1";
  } catch {
    return false;
  }
}

/** Setting or changing a password. With `offer`, it's the one-time question after signing in by email. */
export function PasswordSheet({ offer, onSaved, onClose }: { offer?: boolean; onSaved: () => void; onClose: () => void }) {
  const me = useMe();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (password.length < 8) {
      setError("Use at least 8 characters for your password.");
      document.getElementById("new-password")?.focus();
      return;
    }
    setBusy(true);
    try {
      await api("PUT", "/api/me/password", { password });
      toast("Saved. You can now sign in with your email and password.");
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={offer ? "Set a password?" : me.hasPassword ? "Change password" : "Set a password"}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save} disabled={busy}>
          Save password
        </button>
      }
    >
      <p className="hint">{offer ? "Then you won't need to check your email each time you sign in. " : "You'll use it with your email to sign in. "}You can still get a sign-in link by email any time.</p>
      <p className="hint">Saving it signs you out everywhere else, including any AI assistant you connected.</p>
      <div className="field">
        <label htmlFor="new-password">New password</label>
        <input id="new-password" type="password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        <p className="hint">At least 8 characters.</p>
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
