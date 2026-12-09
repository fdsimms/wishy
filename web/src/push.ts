import { api } from "./api.ts";

// Notifications on this device (server/src/push.ts). Needs the service worker (worker.ts), so it only exists in the
// real build, and a browser that has push: on an iPhone that means Wishy added to the home screen.

export type PushState = "unsupported" | "off" | "on" | "blocked";

const supported = () => import.meta.env.PROD && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** The browser's subscription for this device, if it has one. */
async function current() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return "unsupported";
  try {
    // Not offered when the server has no keys.
    if (!(await api<{ publicKey: string | null }>("GET", "/api/push/key")).publicKey) return "unsupported";
    if (Notification.permission === "denied") return "blocked";
    return (await current()) && Notification.permission === "granted" ? "on" : "off";
  } catch {
    return "unsupported";
  }
}

const keyBytes = (base64Url: string) => {
  const raw = atob(base64Url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64Url.length / 4) * 4, "="));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Asks the browser's permission, subscribes this device and tells the server. Resolves the state afterwards. */
export async function turnOnPush(): Promise<PushState> {
  const { publicKey } = await api<{ publicKey: string | null }>("GET", "/api/push/key");
  if (!publicKey) return "unsupported";
  if ((await Notification.requestPermission()) !== "granted") return Notification.permission === "denied" ? "blocked" : "off";
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  // Sent every time, so the server's copy follows whoever is signed in on this device.
  await api("POST", "/api/push/subscribe", sub.toJSON());
  return "on";
}

export async function turnOffPush(): Promise<PushState> {
  const sub = await current();
  if (sub) {
    await api("POST", "/api/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  return "off";
}
