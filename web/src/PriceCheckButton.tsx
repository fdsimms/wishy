import { useState } from "react";
import type { PriceCheck } from "../../shared/types.ts";
import { api, errorText } from "./api.ts";
import { money } from "./ui.tsx";

/**
 * "Check price now" on someone else's wish that has a link: the server reads the store's page again and
 * this says what it found, each fact on its own line. It changes nothing on the list.
 */
export function PriceCheckButton({ itemId, priceCents, secret }: { itemId: string; priceCents: number | null; secret?: string }) {
  const [state, setState] = useState<"idle" | "checking" | { found: PriceCheck } | { error: string }>("idle");
  const check = async () => {
    setState("checking");
    try {
      setState({ found: await api<PriceCheck>("POST", `/api/items/${itemId}/check`) });
    } catch (e) {
      setState({ error: errorText(e) });
    }
  };
  const found = typeof state === "object" && "found" in state ? state.found : null;
  return (
    <div className={secret ? `pricecheck ${secret}` : "pricecheck"}>
      <button className="btn ghost small" onClick={check} disabled={state === "checking"}>
        {state === "checking" ? "Checking…" : "Check price now"}
      </button>
      {typeof state === "object" && "error" in state && <p className="hint">{state.error}</p>}
      {found && (
        <>
          {found.priceCents == null ? (
            <p className="hint">The store's page doesn't show a price.</p>
          ) : found.priceCents === priceCents ? (
            <p className="hint">Still {money(found.priceCents)}, the price on the list.</p>
          ) : (
            <>
              <p className="hint">The store says {money(found.priceCents)} now.</p>
              {priceCents != null && <p className="hint">The list says {money(priceCents)}.</p>}
            </>
          )}
          {found.available === false && <p className="hint">The store says it's out of stock.</p>}
          {found.available === true && <p className="hint">The store says it's in stock.</p>}
        </>
      )}
    </div>
  );
}
