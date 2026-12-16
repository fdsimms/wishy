// A store link sent to Wishy from somewhere else, to start a new item with. It arrives in the address:
// Android's share sheet opens /wishy/?url=…&text=… (the share_target in manifest.webmanifest), and
// anything else (a bookmark, a shortcut) can open #/add?url=…. It's kept for this tab until your own
// list is on screen, which opens "Add something" with the link in it.

const KEY = "wishy-shared-link";

/** The first web address in what was shared. Many apps put the link in the text, after the page's name. */
export function linkFrom(search: string, hash: string): string | null {
  const added = /^#\/?add\?(.*)$/.exec(hash);
  const params = new URLSearchParams(added ? added[1] : search);
  for (const value of [params.get("url"), params.get("text"), params.get("title")]) {
    const found = firstLink(value ?? "");
    if (found) return found;
  }
  return null;
}

/** The first web address in some text (a shared page's text, or what was copied), or null. */
export function firstLink(text: string): string | null {
  return /https?:\/\/[^\s<>"]+/i.exec(text)?.[0] ?? null;
}

/** Run once, before the app starts: keeps a shared link and tidies it out of the address. */
export function catchSharedLink() {
  const link = linkFrom(location.search, location.hash);
  // Something shared with no link in it (a line of text) is tidied away too, and Wishy opens as usual.
  const shared = /^#\/?add\b/.test(location.hash) || /[?&](url|text|title)=/.test(location.search);
  if (!link && !shared) return;
  try {
    if (link) sessionStorage.setItem(KEY, link);
  } catch {}
  history.replaceState(null, "", location.pathname + "#/");
}

export function hasSharedLink(): boolean {
  try {
    return !!sessionStorage.getItem(KEY);
  } catch {
    return false;
  }
}

/** The shared link, once: whoever takes it puts it in the item sheet. */
export function takeSharedLink(): string | null {
  try {
    const link = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return link;
  } catch {
    return null;
  }
}
