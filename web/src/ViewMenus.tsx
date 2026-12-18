import { useState, type ReactNode } from "react";
import { Icon, Sheet } from "./ui.tsx";

/**
 * The menus that sort and narrow a page (ViewSelects). On a phone they took about 150px above the
 * first thing on the page, so there they're one quiet "Sort and show" button that opens them in a sheet;
 * from 700px wide there's room for them on the page, a tap each, as before. The button is tinted green
 * while `narrowed` (something is hidden), beside the page's own "Showing 5 of 8" line.
 */
export function ViewMenus({ narrowed, children }: { narrowed: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="viewbar viewbar-wide">{children}</div>
      <div className="viewbar-narrow">
        <button className={narrowed ? "btn small narrowed" : "btn small"} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <Icon name="sliders" size={18} />
          Sort and show
        </button>
      </div>
      {open && (
        <Sheet
          title="Sort and show"
          onClose={() => setOpen(false)}
          closeLabel="Close"
          action={
            <button className="btn primary" onClick={() => setOpen(false)}>
              Done
            </button>
          }
        >
          {children}
        </Sheet>
      )}
    </>
  );
}
