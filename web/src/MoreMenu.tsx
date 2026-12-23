import { Icon, type IconName } from "./ui.tsx";
import { useMenu } from "./menu.ts";

export type MoreItem = { label: string; icon: IconName; onClick?: () => void; href?: string };

/**
 * Less-used actions behind one button, so a page or a person's gifts show one or two buttons instead of a row
 * of them. The button says what it's for in words ("More for Mom"), not three dots alone, so it's found
 * by people who don't use many apps. A link (`href`) opens a page; anything else runs `onClick`.
 */
export function MoreMenu({ label, items }: { label: string; items: MoreItem[] }) {
  const { open, setOpen, wrap, trigger, key, choose } = useMenu();
  return (
    <div className="moremenu" ref={wrap} onKeyDown={key}>
      <button ref={trigger} className="btn small" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
        <Icon name="chevron-down" size={16} />
      </button>
      {open && (
        <div className="menu" role="menu" aria-label={label}>
          {items.map((it) =>
            it.href ? (
              <a key={it.label} role="menuitem" tabIndex={-1} href={it.href} onClick={() => setOpen(false)}>
                <Icon name={it.icon} size={18} /> {it.label}
              </a>
            ) : (
              <button key={it.label} role="menuitem" tabIndex={-1} onClick={() => choose(it.onClick ?? (() => {}))}>
                <Icon name={it.icon} size={18} /> {it.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
