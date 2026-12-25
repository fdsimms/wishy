import { useRef, useState } from "react";
import type { Person } from "../../../shared/types.ts";
import { errorText, uploadPicture } from "../api.ts";
import { GiftPic } from "../papers.tsx";
import { shrinkPhoto } from "../photo.ts";
import type { WishIconName } from "../wishIcon.tsx";

/**
 * A wish's picture, beside its name: the one from the store's page or their own, or the drawing it gets when it
 * has none (`icon`, from what it's called). A tap on it adds one from their photos, or takes one.
 */
export function PictureField({ owner, icon, image, onChange }: { owner: Person; icon: WishIconName; image: string; onChange: (image: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      onChange(await uploadPicture(await shrinkPhoto(file)));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
      // So picking the same file again still counts as a change.
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="picturefield">
      <button type="button" onClick={() => input.current?.click()} disabled={busy} aria-label={image ? "Change the picture" : "Add a picture"}>
        <GiftPic person={owner} wrap="open" icon={icon} image={image} size={82} />
        <span className={busy ? "waiting" : undefined}>{busy ? "Adding…" : image ? "Change" : "Add picture"}</span>
      </button>
      {image && !busy && (
        <button type="button" onClick={() => onChange("")}>
          Remove
        </button>
      )}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {error && (
        <span className="hint" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
