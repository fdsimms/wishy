import { firstLink } from "./sharedLink.ts";
import { Icon, useToast } from "./ui.tsx";

/**
 * "Add a link" on your own list. An iPhone won't put a home-screen web app in its Share menu (an
 * Android phone does, through the manifest's share_target), so this is the iPhone's way in: copy a store's
 * link, open Wishy, tap this. Reading the clipboard makes the phone show its own Paste button first, so
 * nothing is read without a tap. Not shown where the browser can't read the clipboard at all.
 */
export function CopiedLinkButton({ onLink }: { onLink: (link: string) => void }) {
  const toast = useToast();
  if (!navigator.clipboard?.readText) return null;
  const paste = async () => {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Paste refused, or the browser asked and was told no.
      return toast("Wishy couldn't read what you copied. Tap Paste when your phone asks, or tap Add a wish and paste the link there.");
    }
    const link = firstLink(text);
    if (link) onLink(link);
    else toast("There's no link in what you copied. In Safari or a store's app, tap Share, then Copy, and try again.");
  };
  return (
    <button className="btn" onClick={paste}>
      <Icon name="link" /> Add a link
    </button>
  );
}
