import type { CSSProperties, ReactNode, Ref } from "react";
import { WantHeart } from "./ui.tsx";

/**
 * A wish, a gift or an idea as one row, everywhere they're listed: its picture (GiftPic, which says how far along
 * it is), its name, a few short facts, and one button or what's at the end (`end`). A tap anywhere else opens it
 * (`onOpen`), so the row only leaves out what opening it shows. `secret` is blurred by "Hide gift details".
 */
export function WishRow({
  pic,
  title,
  wants,
  note,
  facts = [],
  end,
  onOpen,
  openLabel,
  secret,
  className = "",
  rowRef,
  style,
  children,
}: {
  pic: ReactNode;
  title: string;
  /** They really want it. */
  wants?: boolean;
  note?: string;
  /** One fact per line. The empty ones are left out. */
  facts?: ReactNode[];
  end?: ReactNode;
  onOpen?: () => void;
  openLabel?: string;
  secret?: boolean;
  className?: string;
  rowRef?: Ref<HTMLDivElement>;
  style?: CSSProperties;
  /** Under the row, across its width (the buttons for arranging). */
  children?: ReactNode;
}) {
  // The heart stays beside the last word, rather than going to a line of its own.
  const last = title.split(" ").at(-1) ?? title;
  return (
    <div className={`wish ${className}`} ref={rowRef} style={style}>
      {pic}
      <div className={secret ? "wish-t gift-private" : "wish-t"}>
        <h3 className="title">
          {wants ? (
            <>
              {title.slice(0, -last.length)}
              <span className={last.length < 20 ? "nowrap" : undefined}>
                {last}
                <WantHeart />
              </span>
            </>
          ) : (
            title
          )}
        </h3>
        {note && <span className="wnote sub">{note}</span>}
        {facts.filter(Boolean).map((f, i) => (
          <span key={i} className="sub">
            {f}
          </span>
        ))}
      </div>
      {onOpen && <button className="wopen" onClick={onOpen} aria-label={openLabel ?? `More about ${title}`} />}
      {end}
      {children}
    </div>
  );
}
