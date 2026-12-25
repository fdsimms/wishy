import { useEffect, useState } from "react";
import type { HomeView } from "../../../shared/types.ts";
import { api, errorText, seenAnswer } from "../api.ts";
import { Sheet, useMe, useToast } from "../ui.tsx";

/**
 * Deleting your own account, after saying plainly what goes with it. It can't be undone, so it names
 * your lists and asks you to press a button that says exactly that.
 */
export function DeleteAccountSheet({ onDeleted, onClose }: { onDeleted: () => void; onClose: () => void }) {
  const me = useMe();
  // Your lists, by name, so it's clear what goes. It opens from any screen, so it looks them up.
  const [lists, setLists] = useState<HomeView["mine"]>(() => seenAnswer<HomeView>("/api/home")?.mine ?? []);
  useEffect(() => {
    api<HomeView>("GET", "/api/home").then((h) => setLists(h.mine), () => {});
  }, []);
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    setDeleting(true);
    setError("");
    try {
      await api("DELETE", "/api/me", { confirm: true });
      toast("Your account is deleted.");
      onDeleted();
    } catch (e) {
      setError(errorText(e));
      setDeleting(false);
    }
  };

  const names = lists.map((l) => `"${l.title}"`);
  const yourLists = names.length === 0 ? "" : names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

  return (
    <Sheet
      title="Delete your account"
      onClose={onClose}
      action={
        <button className="btn danger" onClick={remove} disabled={deleting}>
          {deleting ? "Deleting…" : "Delete my account"}
        </button>
      }
    >
      <p>This deletes {me.email} from Wishy. It can't be undone.</p>
      <ul className="plainlist">
        {lists.length > 0 && <li>Your {lists.length === 1 ? "list" : "lists"}, {yourLists}, will be deleted. Anyone who marked a gift on {lists.length === 1 ? "it" : "one"} gets an email listing what they'd marked.</li>}
        <li>You'll be taken off everyone else's lists and out of their groups. Groups you made are deleted.</li>
        <li>Gifts you said you're getting become available again. If you were splitting one, the others keep it. Anything you sent that can already be opened stays with them.</li>
        <li>Your gift cards and vouchers are deleted, with their codes, links and photos, unless you share them with someone. So is anything you haven't opened yet. Copy any you still need first.</li>
        <li>Your comments, ideas and budgets are deleted.</li>
      </ul>
      <p className="hint">If someone shares a list with you again, you can come back with a new account.</p>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
