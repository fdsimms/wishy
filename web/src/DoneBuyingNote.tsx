/**
 * Above the wishes of a list you said you're done buying for: says so, and why the wishes still
 * available are folded, with the way back one tap away rather than on the Your gifts tab.
 */
export function DoneBuyingNote({ ownerName, onStillBuying }: { ownerName: string; onStillBuying: () => void }) {
  return (
    <div className="callout">
      <h2>You're done buying for {ownerName}</h2>
      <p className="hint">The wishes still available are folded below. Only you can see this.</p>
      <button className="btn small start no-print" onClick={onStillBuying}>
        I'm still buying
      </button>
    </div>
  );
}
