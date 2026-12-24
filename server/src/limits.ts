import { isIP } from "node:net";

// How often one internet connection can ask to sign in or to connect an app. A whole family signs in from one house, so
// it's counted per connection and set far above what a houseful of people needs (server/test/limits.test.ts has 15 of them
// at once). Kept in memory: there's one server, and starting again from nothing after a deploy does no harm.

const HOUR = 3600_000;

/** How many of each one connection gets in an hour. */
export const PER_HOUR = {
  /** Asking for a sign-in email, whether or not the address has an account. */
  emails: 100,
  /** Codes that aren't right. The link in the email is never counted, so it always works. */
  codes: 200,
  /** Passwords that aren't right. */
  passwords: 200,
  /** Apps registering to be connected (oauth.ts). Claude registers from its own servers, so everyone's count together. */
  apps: 60,
};

export interface Limiter {
  /** Counts one more for `who`. False when they've had them all, and then it isn't counted. */
  take(who: string): boolean;
  /** Takes one back, for a try that turned out to be right. */
  giveBack(who: string): void;
}

/** Allows `max` an hour for each caller. The hour starts at their first. `remembered` is how many callers it keeps count of. */
export function createLimiter(max: number, now: () => Date, remembered = 10_000): Limiter {
  const counts = new Map<string, { n: number; until: number }>();
  const current = (who: string, t: number) => {
    const c = counts.get(who);
    return c && c.until > t ? c : undefined;
  };
  return {
    take(who) {
      const t = now().getTime();
      const c = current(who, t);
      if (c) {
        if (c.n >= max) return false;
        c.n++;
        return true;
      }
      counts.delete(who);
      if (counts.size >= remembered) for (const [k, v] of counts) if (v.until <= t) counts.delete(k);
      // Still full: the ones who began longest ago go, so it never grows past this.
      for (const k of counts.keys()) {
        if (counts.size < remembered) break;
        counts.delete(k);
      }
      counts.set(who, { n: 1, until: t + HOUR });
      return true;
    },
    giveBack(who) {
      const c = current(who, now().getTime());
      if (c && c.n > 0) c.n--;
    },
  };
}

/** An IPv6 connection is a whole block of addresses, so they count as one: the first 56 bits, as home connections are given. */
function networkOf(address: string): string {
  if (isIP(address) !== 6) return address;
  // The URL parser writes every form of an address one way: in hex, with no zone.
  const plain = new URL(`http://[${address.split("%")[0]}]`).hostname.slice(1, -1);
  const [head, tail] = plain.split("::");
  const before = head ? head.split(":") : [];
  const after = tail ? tail.split(":") : [];
  const g = [...before, ...Array<string>(8 - before.length - after.length).fill("0"), ...after].map((x) => parseInt(x, 16));
  // An IPv4 address written as an IPv6 one.
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".");
  return `${[g[0], g[1], g[2], g[3] & 0xff00].map((x) => x.toString(16)).join(":")}::/56`;
}

/**
 * Whose request this is, for counting. Fly's proxy names the caller in `Fly-Client-IP`, and nothing reaches the server there
 * except through it. Anywhere else a caller could write that header themselves, so it's the connection's own address.
 */
export function clientOf(flyClientIp: string | undefined, socketAddress: string | undefined, onFly: boolean): string {
  const named = flyClientIp?.trim();
  const address = onFly && named && isIP(named) ? named : socketAddress;
  return address ? networkOf(address) : "unknown";
}
