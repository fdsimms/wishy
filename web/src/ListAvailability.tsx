// What a shared list's card says about it: the list's name, then how much is still available, then the bar.
// Each is its own line, so a long name or a longer count never wraps in the middle of a sentence.
// Home and the lists kept for someone else show the same thing, so they share this.

export function ListAvailability({ list }: { list: { title: string; itemCount: number; availableCount: number } }) {
  const { title, itemCount, availableCount } = list;
  return (
    <>
      <span className="sub">{title}</span>
      <span className="sub">
        {itemCount === 0 ? "Nothing on it yet" : availableCount === 0 ? "Someone is getting every gift" : `${availableCount} of ${itemCount} still available`}
      </span>
      {itemCount > 0 && (
        // The bar is what the words say: how much is still available.
        <div className="bar" role="img" aria-label={`${availableCount} of ${itemCount} still available`}>
          <i style={{ width: `${(availableCount / itemCount) * 100}%` }} />
        </div>
      )}
    </>
  );
}
