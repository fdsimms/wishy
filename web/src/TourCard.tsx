import { useContext } from "react";
import { AccountContext } from "./ui.tsx";

/**
 * Shown on Home until someone has seen the tour or turned it down. The tour used to open over the
 * home screen by itself, before they had seen anything to learn about; now they see their lists first
 * and choose.
 */
export function TourCard() {
  const account = useContext(AccountContext);
  return (
    <div className="card callout">
      <h3>New to Wishy?</h3>
      <p className="hint">Take a short tour to see how to make your list, share it and pick gifts.</p>
      <div className="row">
        <button className="btn primary start" onClick={account.tour}>
          Take the tour
        </button>
        <button className="btn ghost start" onClick={account.dismissTour}>
          Not now
        </button>
      </div>
    </div>
  );
}
