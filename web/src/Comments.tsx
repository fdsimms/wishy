import { useState } from "react";
import type { Comment } from "../../shared/types.ts";
import type { GiftRun } from "./giftSteps.ts";
import { Avatar } from "./papers.tsx";
import { filledIn } from "./ui.tsx";

/** What everyone buying for someone says to each other, on the Comments tab of their list. The list's owner never sees it. */
export function Comments({ comments, newIds, ownerName, listId, run }: { comments: Comment[]; newIds: Set<string>; ownerName: string; listId: string; run: GiftRun }) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(body, "comment-body", "Type your comment first.", setError)) return;
    setError("");
    setSending(true);
    // Keep what they typed unless it was posted.
    if (await run("POST", `/api/lists/${listId}/comments`, { body }, "Comment posted")) setBody("");
    setSending(false);
  };
  return (
    <div className="comments">
      <p className="lede">
        {ownerName} can't see these. {comments.length === 0 && "Plan with the others here, like who's splitting a gift."}
      </p>
      <div>
        {comments.map((c) => (
          <div key={c.id} className="comment">
            <Avatar person={c.author} size={36} />
            <div className="spacer">
              {newIds.has(c.id) && <span className="badge">New</span>}
              <div className="comment-body gift-private">{c.body}</div>
              <div className="hint">
                {c.mine ? "You" : c.author.name} · {new Date(c.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
              </div>
            </div>
            {c.mine && (
              <button className="btn ghost danger" onClick={() => run("DELETE", `/api/comments/${c.id}`, undefined, "Comment deleted")}>
                Delete
              </button>
            )}
          </div>
        ))}
      </div>
      <form className="field" onSubmit={post}>
        <label htmlFor="comment-body">Add a comment</label>
        {error && <p className="error">{error}</p>}
        <textarea id="comment-body" value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Everyone but ${ownerName} will see this`} />
        <button className="btn primary start" disabled={sending}>
          {sending ? "Posting…" : "Post"}
        </button>
      </form>
    </div>
  );
}
