import { useState } from "react";
import { addTax, parseRate } from "../../shared/tax.ts";
import { money, parsePrice } from "./ui.tsx";

const KEY = "wishy-tax-rate";

const savedRate = () => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

/**
 * A calculator under "What you paid": type the tax rate and it works out the total from the price in the box above.
 * "Use" puts that total in the box. The rate is remembered on this device, since most people shop in one place.
 */
export function TaxHelper({ paid, onUse }: { paid: string; onUse: (dollars: string) => void }) {
  const [open, setOpen] = useState(false);
  const [rate, setRate] = useState(savedRate);
  const cents = parsePrice(paid);
  const percent = parseRate(rate);

  const change = (v: string) => {
    const t = v.replace(/[^\d.]/g, "");
    setRate(t);
    try {
      if (t) localStorage.setItem(KEY, t);
      else localStorage.removeItem(KEY);
    } catch {
      // Private browsing can refuse storage; the rate just isn't remembered.
    }
  };

  if (!open) {
    return (
      <button type="button" className="btn ghost small start" onClick={() => setOpen(true)}>
        Add sales tax
      </button>
    );
  }

  const result = cents != null && percent != null ? addTax(cents, percent) : null;
  return (
    <div className="field">
      <label htmlFor="gift-tax">Sales tax rate (%)</label>
      <input id="gift-tax" inputMode="decimal" autoComplete="off" value={rate} onChange={(e) => change(e.target.value)} placeholder="e.g. 8.25" />
      {percent === undefined && <span className="hint">That doesn't look like a tax rate. Try 8.25.</span>}
      {percent !== undefined && cents == null && <span className="hint">Enter the price above first.</span>}
      {result && percent !== null && (
        <>
          <span className="hint">Price: {money(cents)}</span>
          <span className="hint">Tax: {money(result.taxCents) || "$0"}</span>
          <span className="hint">Total: {money(result.totalCents)}</span>
          <button type="button" className="btn small start" onClick={() => onUse((result.totalCents / 100).toFixed(2))}>
            Use {money(result.totalCents)} as what you paid
          </button>
        </>
      )}
    </div>
  );
}
