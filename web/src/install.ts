/** Which kind of phone this is, for the "Add to home screen" steps. Null on a computer. */
export type Phone = "iphone" | "android";

export function detectPhone(): Phone | null {
  const ua = navigator.userAgent;
  // An iPad asks for the desktop site and says it's a Mac, but a Mac has no touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iphone";
  if (/Android/.test(ua)) return "android";
  return null;
}

/** True when Wishy was opened from the home screen, where there's nothing left to add. */
export function isInstalled(): boolean {
  return (navigator as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
}

/** Whether to offer the steps at all: on a phone or tablet, in the browser. */
export const canInstall = () => detectPhone() !== null && !isInstalled();
