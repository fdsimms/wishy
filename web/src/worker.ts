// Registers sw.js (web/public), which keeps the app's own files so Wishy opens with no signal. Only in the
// real build: during development a cached copy of the app would hide the change you just made.
export function registerWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {});
  });
}
