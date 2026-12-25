import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { PHOTOS_MAX } from "../../shared/cards.ts";
import { cardPhoto, errorText, uploadCardPhoto } from "./api.ts";
import { shrinkPhoto } from "./photo.ts";
import { Sheet } from "./ui.tsx";

// Photos of a gift card or voucher: its front and back, or what's in a book of them. One can show the code, so like the
// code they're asked for each time and only ever in memory, never kept on the device (server/src/cards.ts).

/** Sharp enough to read small print or scan a barcode from. */
const SHARP = { side: 1600, bytes: 400_000 };
/** A sheet leaves a copy of itself to slide away (sheetMotion.ts), so its photos have to last a little longer than it does. */
const letGo = (url: string) => setTimeout(() => URL.revokeObjectURL(url), 1000);

/** One photo's address in memory once it has loaded. */
function usePhoto(cardId: string, id: string) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    let made = "";
    setFailed(false);
    cardPhoto(cardId, id).then(
      (jpeg) => {
        if (live) setUrl((made = URL.createObjectURL(jpeg)));
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      if (made) letGo(made);
    };
  }, [cardId, id, tries]);
  return { url, failed, retry: () => setTries(tries + 1) };
}

export interface OpenPhoto {
  url: string;
  n: number;
}

function Thumb({ cardId, id, n, onOpen }: { cardId: string; id: string; n: number; onOpen: (p: OpenPhoto) => void }) {
  const { url, failed, retry } = usePhoto(cardId, id);
  return (
    <button type="button" className={url || failed ? "photo" : "photo skeleton"} disabled={!url && !failed} onClick={() => (url ? onOpen({ url, n }) : retry())} aria-label={url ? `See photo ${n}` : failed ? undefined : `Photo ${n} is loading`}>
      {url ? <img src={url} alt="" /> : failed && <span>Couldn't load this photo. Tap to try again.</span>}
    </button>
  );
}

/** A card's photos, small. A tap opens one (`PhotoSheet`). */
export function CardPhotos({ cardId, ids, onOpen }: { cardId: string; ids: string[]; onOpen: (p: OpenPhoto) => void }) {
  return (
    <div className="stack">
      <h3>{ids.length === 1 ? "Photo" : "Photos"}</h3>
      <div className="photos">
        {ids.map((id, i) => (
          <Thumb key={id} cardId={cardId} id={id} n={i + 1} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

/** One photo as wide as the screen, and a tap to make it bigger where they tapped, for small print. */
export function PhotoSheet({ photo, of, onClose }: { photo: OpenPhoto; of: number; onClose: () => void }) {
  const [big, setBig] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const zoom = (e: React.MouseEvent) => {
    const el = box.current!;
    const at = e.currentTarget.getBoundingClientRect();
    // From the keyboard there's no place they tapped, so the middle.
    const [x, y] = e.detail ? [(e.clientX - at.left) / at.width, (e.clientY - at.top) / at.height] : [0.5, 0.5];
    flushSync(() => setBig(!big));
    el.scrollTo(x * el.scrollWidth - el.clientWidth / 2, y * el.scrollHeight - el.clientHeight / 2);
  };
  return (
    <Sheet title={of > 1 ? `Photo ${photo.n} of ${of}` : "Photo"} onClose={onClose} closeLabel="Close">
      <p className="lede">Tap the photo to make it {big ? "smaller" : "bigger"}.</p>
      <div className={"photobox" + (big ? " big" : "")} ref={box}>
        <button type="button" onClick={zoom} aria-label={big ? "Make the photo smaller" : "Make the photo bigger"}>
          <img src={photo.url} alt="" />
        </button>
      </div>
    </Sheet>
  );
}

/** One just added in a form: it's on the server, and on the card once the form is saved. */
export interface NewPhoto {
  id: string;
  url: string;
}

function Kept({ cardId, id }: { cardId: string; id: string }) {
  const { url, failed } = usePhoto(cardId, id);
  return <div className={url || failed ? "photo" : "photo skeleton"}>{url ? <img src={url} alt="" /> : failed && <span>Couldn't load this photo</span>}</div>;
}

/** Adds and removes photos in the form. `kept` are the ones the card has already, `added` the new ones. */
export function PhotosField({ cardId, kept, added, onKept, onAdded, onBusy }: { cardId?: string; kept: string[]; added: NewPhoto[]; onKept: (ids: string[]) => void; onAdded: (change: (now: NewPhoto[]) => NewPhoto[]) => void; onBusy: (busy: boolean) => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Whether the form is still open, and what to let go of when it closes.
  const live = useRef(true);
  const made = useRef<string[]>([]);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      made.current.forEach(letGo);
    };
  }, []);
  // A phone's camera has a button of its own. A computer only has files to pick.
  const [phone] = useState(() => matchMedia("(pointer: coarse)").matches);
  const count = kept.length + added.length;

  const pick = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    // So picking the same photo again still counts as a change.
    input.value = "";
    if (!files.length) return;
    const room = PHOTOS_MAX - count;
    const working = (on: boolean) => {
      setBusy(on);
      onBusy(on);
    };
    working(true);
    setError("");
    try {
      for (const file of files.slice(0, room)) {
        const jpeg = await shrinkPhoto(file, SHARP);
        const id = await uploadCardPhoto(jpeg);
        if (!live.current) return;
        const url = URL.createObjectURL(jpeg);
        made.current.push(url);
        onAdded((now) => [...now, { id, url }]);
      }
      if (files.length > room) setError(`It can have up to ${PHOTOS_MAX} photos, so we added the first ${room} of those.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      working(false);
    }
  };
  const remove = (n: number, onClick: () => void) => (
    <button type="button" className="btn ghost" onClick={onClick} aria-label={`Remove photo ${n}`}>
      Remove
    </button>
  );
  return (
    <div className="field">
      <span className="fieldlabel">Photos (optional)</span>
      {count > 0 && (
        <div className="photos">
          {kept.map((id, i) => (
            <div key={id}>
              <Kept cardId={cardId!} id={id} />
              {remove(i + 1, () => onKept(kept.filter((k) => k !== id)))}
            </div>
          ))}
          {added.map((p, i) => (
            <div key={p.id}>
              <div className="photo">
                <img src={p.url} alt="" />
              </div>
              {remove(kept.length + i + 1, () => onAdded((now) => now.filter((a) => a.id !== p.id)))}
            </div>
          ))}
        </div>
      )}
      {busy ? (
        <span className="hint waiting" role="status">
          Adding…
        </span>
      ) : count < PHOTOS_MAX ? (
        <div className="actions">
          {phone && (
            <button type="button" className="btn small" onClick={() => camera.current?.click()}>
              Take a photo
            </button>
          )}
          <button type="button" className="btn small" onClick={() => library.current?.click()}>
            {phone ? "Choose a photo" : "Add a photo"}
          </button>
        </div>
      ) : (
        <span className="hint">That's as many photos as it can have.</span>
      )}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Take a photo" onChange={(e) => void pick(e.target)} />
      <input ref={library} type="file" accept="image/*" multiple hidden aria-label="Choose a photo" onChange={(e) => void pick(e.target)} />
      {error ? (
        <p className="error">{error}</p>
      ) : (
        <span className="hint">e.g. the front and back of the card. Only you and the people who have it can see them.</span>
      )}
    </div>
  );
}
