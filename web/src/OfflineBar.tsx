import { useOffline } from "./offline.ts";

/** Says so when the screen is showing what it last saw, because the server couldn't be reached. */
export function OfflineBar() {
  return useOffline() ? (
    <div className="offlinebar" role="status">
      <b>No connection.</b>
      <span>You're seeing what Wishy last showed. Changes won't work until you're back online.</span>
    </div>
  ) : null;
}
