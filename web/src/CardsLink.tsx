import { Icon } from "./ui.tsx";

/** The way to your gift cards and vouchers, on Home: up the page while there's something left to use, and at its end otherwise. */
export function CardsLink({ toUse }: { toUse: number }) {
  return (
    <a className="listcard" href="#/cards">
      <span className="meta">
        <span className="rowtitle">Gift cards and vouchers</span>
        {toUse > 0 && <span className="sub">{toUse === 1 ? "You have 1 to use" : `You have ${toUse} to use`}</span>}
      </span>
      <Icon name="chevron-right" className="chev" />
    </a>
  );
}
