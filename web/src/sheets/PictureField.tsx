import { useRef, useState } from "react";
import { errorText, uploadPicture } from "../api.ts";
import { shrinkPhoto } from "../photo.ts";
import { Thumb } from "../ui.tsx";

/** An item's picture: shows it, and lets the owner add one from their photos (or take one) or remove it. */
export function PictureField({ image, onChange }: { image: string; onChange: (image: string) => void }) {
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
    <div className="field">
      <span className="fieldlabel">Picture</span>
      <div className="sheet-pic">
        {image && <Thumb src={image} />}
        <button className="btn small" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? "Adding the picture…" : image ? "Change picture" : "Add a picture"}
        </button>
        {image && !busy && (
          <button className="btn ghost small" onClick={() => onChange("")}>
            Remove picture
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {error && (
        <span className="hint" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
