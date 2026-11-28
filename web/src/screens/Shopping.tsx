import { useEffect, useRef, useState } from "react";
import type { ShoppingGift, Stage } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, TopBar, joinNames, money, useToast } from "../ui.tsx";

const STAGES: Stage[] = ["ordered", "arrived", "wrapped"];

/** Everything this person is getting, for everyone, grouped by who it's for. */
export function Shopping() {
  const toast = useToast();
  const [gifts, setGifts] = useState<ShoppingGift[] | null>(null);
  const [error, setError] = useState("");
  const busy = useRef(false);

  const load = () => api<ShoppingGift[]>("GET", "/api/shopping").then(setGifts, (e) => setError(errorText(e)));
  useEffect(() => {
    load();
  }, []);

  const change = async (method: string, path: string, body?: unknown, done?: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await api(method, path, body);
      if (done) toast(done);
    } catch (e) {
      toast(errorText(e));
    } finally {
      busy.current = false;
      load();
    }
  };

  const people = gifts ? [...new Map(gifts.map((g) => [g.for.id, g.for])).values()] : [];

  return (
    <>
      <TopBar back />
      <h1 style={{ marginTop: 4 }}>Your shopping</h1>
      <p className="hint" style={{ margin: "4px 0 0" }}>
        Everything you're getting, for everyone. Only you see this page.
      </p>
      {error && <p className="error">{error}</p>}
      <div className="stack" style={{ marginTop: 16 }}>
        {gifts && gifts.length === 0 && <p className="empty">You haven't picked anything yet. Open someone's list and tap "I'll get this".</p>}
        {people.map((p) => {
          const theirs = gifts!.filter((g) => g.for.id === p.id);
          const total = theirs.reduce((n, g) => n + (g.myShareCents ?? 0), 0);
          return (
            <div key={p.id} className="card budget">
              <div className="row">
                <Avatar person={p} size={30} />
                <h3 className="spacer">
                  <a href={`#/list/${theirs[0].listId}`} style={{ color: "inherit", textDecoration: "none" }}>
                    {p.name}
                  </a>
                </h3>
                <span className="price">{money(total)}</span>
              </div>
              {theirs.map((g) => (
                <div key={g.claimId} className="gift">
                  <div className="what">
                    <div>{g.title}</div>
                    <div className="hint">
                      {g.myShareCents != null ? `Your share ${money(g.myShareCents)}` : "No price"}
                      {g.with.length > 0 && ` · with ${joinNames(g.with)}`}
                      {g.offList && " · not on the list"}
                    </div>
                    {g.removed && <div className="removed">{g.for.name} took this off their list</div>}
                  </div>
                  {g.status === "getting" ? (
                    <div className="actions">
                      <button className="btn small primary" onClick={() => change("PATCH", `/api/claims/${g.claimId}`, { status: "bought" }, "Marked bought")}>
                        Mark bought
                      </button>
                      <button className="btn ghost small" onClick={() => change("POST", `/api/claims/${g.claimId}/leave`, undefined, "Removed from your shopping")}>
                        {g.with.length ? "Leave" : "Not getting it"}
                      </button>
                    </div>
                  ) : (
                    <div className="stage" role="group" aria-label="Where this gift is">
                      {STAGES.map((s) => (
                        <button key={s} className={g.stage === s ? "on" : ""} onClick={() => change("PATCH", `/api/claims/${g.claimId}`, { stage: s })}>
                          {s.charAt(0).toUpperCase() + s.slice(1)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}
