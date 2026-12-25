import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { withoutTracking } from "./tracking.ts";

export type DB = DatabaseSync;

// Each entry runs once, in order; PRAGMA user_version records how many have run.
// Never edit one that has shipped: add a new entry instead. Most are SQL; one that has to work out new
// values row by row is a function of the database instead. server/test/migrations.test.ts pins every
// shipped entry, so editing, moving or inserting before one fails the build.
export const MIGRATIONS: (string | ((db: DB) => void))[] = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    -- Chosen by the person on first sign-in. Until then, suggested_name (what the inviter typed) stands in.
    name TEXT,
    suggested_name TEXT,
    invited_by TEXT REFERENCES users(id),
    created_at TEXT NOT NULL
  );
  CREATE TABLE login_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX login_tokens_user ON login_tokens(user_id, created_at);
  CREATE TABLE sessions (
    id_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE lists (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    reveal_on TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE list_viewers (
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL,
    PRIMARY KEY (list_id, user_id)
  );
  CREATE INDEX list_viewers_user ON list_viewers(user_id);
  CREATE TABLE items (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    price_cents INTEGER,
    priority TEXT NOT NULL,
    qty INTEGER NOT NULL DEFAULT 1,
    open_ended INTEGER NOT NULL DEFAULT 0,
    links TEXT NOT NULL DEFAULT '[]',
    position REAL NOT NULL,
    removed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX items_list ON items(list_id);
  -- A claim on an item (item_id set) or a gift not on the list (item_id null, title set).
  CREATE TABLE claims (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    item_id TEXT REFERENCES items(id) ON DELETE CASCADE,
    title TEXT,
    price_cents INTEGER,
    note TEXT NOT NULL DEFAULT '',
    qty INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL,
    stage TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX claims_list ON claims(list_id);
  CREATE INDEX claims_item ON claims(item_id);
  CREATE TABLE claim_givers (
    claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (claim_id, user_id)
  );
  CREATE INDEX claim_givers_user ON claim_givers(user_id);
  CREATE TABLE ideas (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    suggested_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );
  -- A person's own named set of people ("Family") for sharing a list in one tap.
  CREATE TABLE groups (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE group_members (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, user_id)
  );
  -- What someone plans to spend on a person. Only the person who set it ever sees it.
  CREATE TABLE budgets (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    for_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cents INTEGER NOT NULL,
    PRIMARY KEY (user_id, for_user_id)
  );
  `,
  `
  -- Comments between the people a list is shared with. The list's owner never sees them.
  CREATE TABLE comments (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX comments_list ON comments(list_id, created_at);
  -- When each person last opened each list, for "2 new comments" on the home screen.
  CREATE TABLE list_reads (
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seen_at TEXT NOT NULL,
    PRIMARY KEY (list_id, user_id)
  );
  `,
  `
  -- A group can share its members' lists with each other automatically. A list_viewers row made
  -- that way remembers its group, so leaving or deleting the group takes it away again.
  ALTER TABLE groups ADD COLUMN auto_share INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE list_viewers ADD COLUMN via_group TEXT REFERENCES groups(id) ON DELETE CASCADE;
  `,
  `
  -- A picture of the item: the address of an image on the store's site, found by "Fill in".
  ALTER TABLE items ADD COLUMN image TEXT NOT NULL DEFAULT '';
  `,
  `
  -- An emoji the owner picked as the item's icon, for items with no picture. Empty means the app guesses one from the name.
  ALTER TABLE items ADD COLUMN emoji TEXT NOT NULL DEFAULT '';
  `,
  `
  -- Gift ideas a person keeps for themselves, about someone else. Only user_id ever sees one; the person
  -- it's for, and everyone else, never do. (Ideas on a list are a different thing: those are shared with
  -- the other gifters.)
  CREATE TABLE saved_ideas (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    for_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    price_cents INTEGER,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX saved_ideas_user ON saved_ideas(user_id, for_user_id);
  `,
  `
  -- An item can be kept from some of the people a list is shared with. restricted = 1 means only the
  -- people in item_audience (and the owner) can see it at all. restricted = 0, the default, means
  -- everyone the list is shared with. A restricted item with nobody in item_audience is seen by no one
  -- but its owner, so people leaving the list can never make it visible to everyone else.
  ALTER TABLE items ADD COLUMN restricted INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE item_audience (
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, user_id)
  );
  `,
  // What the givers actually paid for a claim, in total. Separate from the price on the list.
  `
  ALTER TABLE claims ADD COLUMN paid_cents INTEGER;
  `,
  `
  -- When the person last finished or closed the tour of how Wishy works. Null shows it to them once,
  -- including everyone who signed up before there was a tour.
  ALTER TABLE users ADD COLUMN tour_seen_at TEXT;
  `,
  `
  -- What kind of thing an item is ("book"), from a fixed list the server checks. Empty means none.
  ALTER TABLE items ADD COLUMN category TEXT NOT NULL DEFAULT '';
  `,
  `
  -- A draft is an item the owner is still working out. Only the owner ever sees it: it isn't on the list
  -- for anyone else, isn't counted, and can't be taken. Publishing it (draft = 0) puts it on the list.
  ALTER TABLE items ADD COLUMN draft INTEGER NOT NULL DEFAULT 0;
  `,
  `
  -- A shipping tracking number, or the tracking link from the store, that the givers saved. Empty means none.
  ALTER TABLE claims ADD COLUMN tracking TEXT NOT NULL DEFAULT '';
  `,
  `
  -- Other occasions a list can hold gifts for besides its own ("Birthday"), each with its own reveal date.
  -- An item with no occasion_id is for the list's own occasion and reveals on the list's reveal_on.
  -- Deleting an occasion puts its items back on the list's own.
  CREATE TABLE occasions (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    reveal_on TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX occasions_list ON occasions(list_id);
  ALTER TABLE items ADD COLUMN occasion_id TEXT REFERENCES occasions(id) ON DELETE SET NULL;
  `,
  `
  -- What a person has said about buying for a list. Only they ever see it: never the list's owner, and
  -- not the other gifters. watching_since is when they asked to be emailed about new items (null: not
  -- asking). done_at is when they said they're done buying (null: still buying); no emails while it's set.
  CREATE TABLE buying_status (
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    watching_since TEXT,
    done_at TEXT,
    PRIMARY KEY (list_id, user_id)
  );
  -- Items that just went on a list and haven't been emailed about yet. A sweep sends one email per
  -- watcher once the list has been quiet for a while, then clears the rows.
  CREATE TABLE item_news (
    item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    listed_at TEXT NOT NULL
  );
  CREATE INDEX item_news_list ON item_news(list_id);
  `,
  `
  -- Someone who doesn't use Wishy themselves (a young child, a grandparent who won't use an app), whose
  -- list is looked after by one or more people who do (their keepers). kept = 1 never signs in and never
  -- gets an email; their address is a placeholder. Keepers change the list and share it, and see what's
  -- been bought for it, like everyone else it's shared with.
  ALTER TABLE users ADD COLUMN kept INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE keepers (
    person_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    keeper_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (person_id, keeper_id)
  );
  CREATE INDEX keepers_keeper ON keepers(keeper_id);
  `,
  `
  -- A person's sizes and what they like and don't, for anyone getting them a gift. Shown to everyone who
  -- sees one of their lists. Empty means they haven't said.
  ALTER TABLE users ADD COLUMN about_sizes TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN about_likes TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN about_avoid TEXT NOT NULL DEFAULT '';
  `,
  `
  -- When the list's owner ticked off thanking whoever gave this gift. Only the owner ever sees it, and only
  -- once they can see the gift. Null means not yet.
  ALTER TABLE claims ADD COLUMN thanked_at TEXT;
  `,
  `
  -- Reminder emails in November and December (an empty shared list, what's new on lists shared with you,
  -- gifts not bought yet). reminders = 0 means the person turned them off. reminder_token is for the
  -- "stop these emails" link, which works without signing in. reminders_sent keeps each from repeating.
  ALTER TABLE users ADD COLUMN reminders INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE users ADD COLUMN reminder_token TEXT;
  CREATE UNIQUE INDEX users_reminder_token ON users(reminder_token);
  CREATE TABLE reminders_sent (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    sent_at TEXT NOT NULL
  );
  CREATE INDEX reminders_sent_user ON reminders_sent(user_id, kind, sent_at);
  `,
  `
  -- Drawing names in a group: each person gets one other person to buy for. One draw per group per
  -- Christmas (season). Each person only ever sees their own row of draw_pairs, never anyone else's,
  -- not even the group's owner, who runs the draw. draw_rules are pairs of people who shouldn't draw
  -- each other (a couple), kept from year to year; a_id < b_id.
  CREATE TABLE draws (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    season INTEGER NOT NULL,
    budget TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE (group_id, season)
  );
  CREATE TABLE draw_pairs (
    draw_id TEXT NOT NULL REFERENCES draws(id) ON DELETE CASCADE,
    giver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (draw_id, giver_id)
  );
  CREATE INDEX draw_pairs_giver ON draw_pairs(giver_id);
  CREATE TABLE draw_rules (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    a_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    b_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, a_id, b_id)
  );
  `,
  `
  -- exact = 1: the owner only wants this exact one (this model, color, size), not something similar.
  ALTER TABLE items ADD COLUMN exact INTEGER NOT NULL DEFAULT 0;
  `,
  `
  -- Pictures people add to items from their own photos. An item's image is then /api/pictures/<id>.
  -- user_id has no foreign key on purpose: someone who looks after a list adds pictures to it, and
  -- deleting their account must not blank the owner's items. Unused ones are swept after a day.
  CREATE TABLE pictures (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
  `
  -- Sizes and likes as separate fields. The free text from before stays in about_sizes and about_likes, now
  -- "Other sizes" and "Anything else they like", so nothing anyone wrote is lost.
  ALTER TABLE users ADD COLUMN about_shirt TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN about_pants TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN about_shoes TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN about_jacket TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN about_ring TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN about_colors TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN about_interests TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN about_stores TEXT NOT NULL DEFAULT '';
  `,
  `
  -- An item on a list with other occasions can be left for the giver to place: "either Christmas or the
  -- birthday". The giver then says which day on their claim. occasion_pick is null until they have, "" for the
  -- list's own occasion, and an occasion's id otherwise. It only means something on a claim for an item with either = 1.
  ALTER TABLE items ADD COLUMN either INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE claims ADD COLUMN occasion_pick TEXT;
  `,
  `
  -- One time: every item on a list that has other occasions becomes "either day", so its giver chooses. A gift
  -- already taken keeps the day its item was for (the list's own when the item had none).
  UPDATE claims SET occasion_pick = COALESCE((SELECT i.occasion_id FROM items i WHERE i.id = claims.item_id), '')
    WHERE occasion_pick IS NULL AND item_id IN (SELECT id FROM items WHERE either = 0 AND list_id IN (SELECT list_id FROM occasions));
  UPDATE items SET either = 1, occasion_id = NULL WHERE list_id IN (SELECT list_id FROM occasions);
  `,
  `
  -- A list kept for someone who doesn't use Wishy yet, offered to them by email. Nothing moves until they
  -- accept it while signed in with this address: then their lists and everything on them become theirs
  -- (see acceptKept). One offer per person.
  CREATE TABLE kept_invites (
    person_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL COLLATE NOCASE,
    invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );
  CREATE INDEX kept_invites_email ON kept_invites(email);
  `,
  `
  -- Gifts for two people. A gift not on a list can be for the list's person and also for the owner of
  -- also_list_id (a gift for both Mom and Dad). An item can also sit on a second list: the item stays on
  -- list_id, where its gifts are kept, and also_list_id is the partner's list it shows on too, in its own
  -- place there (also_position). Either list going away just drops the second place.
  ALTER TABLE claims ADD COLUMN also_list_id TEXT REFERENCES lists(id) ON DELETE SET NULL;
  ALTER TABLE items ADD COLUMN also_list_id TEXT REFERENCES lists(id) ON DELETE SET NULL;
  ALTER TABLE items ADD COLUMN also_position REAL NOT NULL DEFAULT 0;
  CREATE INDEX items_also_list ON items(also_list_id);
  CREATE INDEX claims_also_list ON claims(also_list_id);
  -- Two people who put items on each other's lists. The one who asked is requester_id; nothing is shared
  -- until the other accepts (accepted_at). A person is in at most one pair.
  CREATE TABLE partners (
    requester_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    other_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    accepted_at TEXT,
    created_at TEXT NOT NULL
  );
  `,
  `
  -- An item can be new on two lists at once, so item_news is keyed by item and list. wants_partner marks an item
  -- copied into next year's list from one that was on a partner's list: it goes on the partner's list too once that
  -- list exists (see linkPending).
  CREATE TABLE item_news_new (
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    listed_at TEXT NOT NULL,
    PRIMARY KEY (item_id, list_id)
  );
  INSERT INTO item_news_new SELECT item_id, list_id, listed_at FROM item_news;
  DROP TABLE item_news;
  ALTER TABLE item_news_new RENAME TO item_news;
  CREATE INDEX item_news_list ON item_news(list_id);
  ALTER TABLE items ADD COLUMN wants_partner INTEGER NOT NULL DEFAULT 0;
  `,
  // A member's own lists go to a group only once they've said yes to it. Everyone already in one stays in.
  // An item taken off one of its two lists remembers that list, so its owner still can't see who is getting it.
  `
  ALTER TABLE group_members ADD COLUMN accepted INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE items ADD COLUMN was_also_list_id TEXT;
  -- Who asked for a sign-in link that came with an invite. Null for one the person asked for themselves.
  ALTER TABLE login_tokens ADD COLUMN invited_by TEXT;
  `,
  // Claude (or another MCP client) connected to someone's account through OAuth (server/src/oauth.ts).
  // A client registers itself; a grant is one person letting one client in, and its tokens go with it.
  // Codes and tokens are kept only as hashes, like sessions.
  `
  CREATE TABLE oauth_clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    redirect_uris TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE oauth_codes (
    code_hash TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    redirect_uri TEXT NOT NULL,
    challenge TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE oauth_grants (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    last_used_at TEXT
  );
  CREATE INDEX oauth_grants_user ON oauth_grants(user_id);
  CREATE TABLE oauth_tokens (
    token_hash TEXT PRIMARY KEY,
    grant_id TEXT NOT NULL REFERENCES oauth_grants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX oauth_tokens_grant ON oauth_tokens(grant_id);
  `,
  // Links saved before tracking was taken out on save (tracking.ts) lose it too: items' links, ideas and saved ideas.
  (db: DB) => {
    for (const row of db.prepare("SELECT id, links FROM items WHERE links != '[]'").all() as { id: string; links: string }[]) {
      const links = (JSON.parse(row.links) as { url: string; label: string }[]).map((l) => ({ ...l, url: withoutTracking(l.url) }));
      const json = JSON.stringify(links);
      if (json !== row.links) db.prepare("UPDATE items SET links = ? WHERE id = ?").run(json, row.id);
    }
    for (const table of ["ideas", "saved_ideas"]) {
      for (const row of db.prepare(`SELECT id, url FROM ${table} WHERE url != ''`).all() as { id: string; url: string }[]) {
        const url = withoutTracking(row.url);
        if (url !== row.url) db.prepare(`UPDATE ${table} SET url = ? WHERE id = ?`).run(url, row.id);
      }
    }
  },
  // An idea can carry a price and a note, which "I'll get this" passes on to the gift it becomes.
  `
  ALTER TABLE ideas ADD COLUMN price_cents INTEGER;
  ALTER TABLE ideas ADD COLUMN note TEXT NOT NULL DEFAULT '';
  `,
  // A person's pronouns: 'they', 'she' or 'he'. See shared/pronouns.ts.
  `
  ALTER TABLE users ADD COLUMN pronouns TEXT NOT NULL DEFAULT 'they';
  `,
  // How the givers are getting a gift: 'online', 'store' or 'made' (shared/types.ts, How). Each has its own steps.
  `
  ALTER TABLE claims ADD COLUMN how TEXT NOT NULL DEFAULT 'online';
  `,
  // A phone or browser that asked for notifications (server/src/push.ts). The endpoint is the push service's address for that one device.
  `
  CREATE TABLE push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX push_subscriptions_user ON push_subscriptions(user_id);
  `,
  // A gift not on the list can be for any number of people (one gift for the whole family). claims.list_id is the
  // list it was marked on, and each other person it's for has a row here, in the order they were picked. This takes
  // the place of claims.also_list_id, which only held one. Either list going away just drops that person.
  // A gift not on the list can also be kept to its givers (private = 1): nobody else giving to the people it's for
  // sees it. The people it's for still do, once their own list shows them what they were given.
  `
  CREATE TABLE claim_also (
    claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    PRIMARY KEY (claim_id, list_id)
  );
  CREATE INDEX claim_also_list ON claim_also(list_id);
  INSERT INTO claim_also (claim_id, list_id) SELECT id, also_list_id FROM claims WHERE also_list_id IS NOT NULL;
  DROP INDEX claims_also_list;
  ALTER TABLE claims DROP COLUMN also_list_id;
  ALTER TABLE claims ADD COLUMN private INTEGER NOT NULL DEFAULT 0;
  `,
  // Settling up a gift several people split (server/src/settle.ts). Each giver can say what they put in; the gift's
  // paid_cents is then the sum of what's been said. A settlement is one person paying another back, for whatever
  // was owed between them at the time.
  `
  CREATE TABLE claim_put_in (
    claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cents INTEGER NOT NULL,
    PRIMARY KEY (claim_id, user_id)
  );
  CREATE TABLE settlements (
    id TEXT PRIMARY KEY,
    from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cents INTEGER NOT NULL,
    at TEXT NOT NULL
  );
  CREATE INDEX settlements_from ON settlements(from_id);
  CREATE INDEX settlements_to ON settlements(to_id);
  `,
  // Watching prices (server/src/prices.ts): the price an item's link showed when it was last read, once a day, and
  // for each person getting it the price they know of: what it was when they said they're getting it, or the last drop
  // they were told about.
  `
  CREATE TABLE price_checks (
    item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
    cents INTEGER,
    checked_at TEXT NOT NULL
  );
  CREATE TABLE price_drops_told (
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cents INTEGER NOT NULL,
    PRIMARY KEY (item_id, user_id)
  );
  `,
  // An optional password to sign in with, beside the emailed link and code. Empty means none. The failure count and the
  // time it stops blocking are what slow down guessing (auth.ts, checkPassword).
  `
  ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN password_failures INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN password_blocked_until TEXT NOT NULL DEFAULT '';
  `,
  // People in a group who aren't taking part when it draws names, kept from year to year like draw_rules.
  `
  CREATE TABLE draw_out (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, user_id)
  );
  `,
  // Wishy stops being only about Christmas. Each person keeps one list, has occasions of their own, and each
  // gift keeps the day its owner first sees it (reveal_on; null is never). Gifts already taken keep exactly
  // the day they had. Lists for Christmases gone by are archived, with everything on them.
  (db: DB) => {
    db.exec(`
      ALTER TABLE users ADD COLUMN birthday TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN christmas INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE occasions ADD COLUMN on_date TEXT NOT NULL DEFAULT '';
      ALTER TABLE occasions ADD COLUMN yearly INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE claims ADD COLUMN reveal_on TEXT;
      ALTER TABLE claims ADD COLUMN for_name TEXT NOT NULL DEFAULT '';
      ALTER TABLE lists ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE buying_status ADD COLUMN done_until TEXT;
      ALTER TABLE draws ADD COLUMN name TEXT NOT NULL DEFAULT 'Christmas';
      -- draws.season now holds the day the drawing is for, as the number YYYYMMDD.
      UPDATE draws SET season = season * 10000 + 1225;
      UPDATE occasions SET on_date = date(reveal_on, '-1 day');
    `);
    type List = { id: string; owner_id: string; title: string; reveal_on: string | null; created_at: string };
    const lists = new Map((db.prepare("SELECT id, owner_id, title, reveal_on, created_at FROM lists").all() as unknown as List[]).map((l) => [l.id, l]));
    const occasions = db.prepare("SELECT id, list_id, name, reveal_on FROM occasions").all() as { id: string; list_id: string; name: string; reveal_on: string }[];
    // The last of several days, and never if any of them is never: nothing is told earlier than before.
    const last = (days: (string | null)[]) => (days.some((d) => d == null) ? null : (days as string[]).sort().at(-1)!);
    const own = (l: List) => ({ name: !l.reveal_on || l.reveal_on.endsWith("-12-26") ? "Christmas" : l.title, on: l.reveal_on });
    const claims = db
      .prepare(
        `SELECT c.id, c.list_id, c.item_id, c.occasion_pick, i.either, i.occasion_id, i.list_id AS item_list, i.also_list_id
         FROM claims c LEFT JOIN items i ON i.id = c.item_id`,
      )
      .all() as { id: string; list_id: string; item_id: string | null; occasion_pick: string | null; either: number | null; occasion_id: string | null; item_list: string | null; also_list_id: string | null }[];
    for (const c of claims) {
      const list = lists.get(c.list_id)!;
      const mine = occasions.filter((o) => o.list_id === c.list_id);
      let forName = own(list).name;
      let on = own(list).on;
      const chosen = mine.find((o) => o.id === (c.either ? c.occasion_pick : c.occasion_id));
      if (chosen) {
        forName = chosen.name;
        on = chosen.reveal_on;
      } else if (c.either && c.occasion_pick == null) {
        on = last([list.reveal_on, ...mine.map((o) => o.reveal_on)]);
      }
      const others = (db.prepare("SELECT list_id FROM claim_also WHERE claim_id = ?").all(c.id) as { list_id: string }[]).map((r) => r.list_id);
      if (c.also_list_id && c.item_list === c.list_id) others.push(c.also_list_id);
      if (others.length) on = last([on, ...others.map((id) => lists.get(id)!.reveal_on)]);
      db.prepare("UPDATE claims SET reveal_on = ?, for_name = ? WHERE id = ?").run(on, forName, c.id);
    }
    // A list is from a Christmas gone by when its owner has one for a later Christmas. Christmas 2026 is
    // revealed on December 26, 2026, and a date from January to November belongs to the Christmas before it.
    const season = (l: List) => {
      const d = l.reveal_on ?? l.created_at.slice(0, 10);
      const year = Number(d.slice(0, 4));
      if (l.reveal_on) return d.slice(5, 7) === "12" ? year : year - 1;
      return d.slice(5) >= "12-26" ? year + 1 : year;
    };
    for (const l of lists.values()) {
      const newer = [...lists.values()].some((o) => o.owner_id === l.owner_id && season(o) > season(l));
      if (newer) db.prepare("UPDATE lists SET archived = 1 WHERE id = ?").run(l.id);
      else if (/^Christmas 20\d\d$/.test(l.title)) db.prepare("UPDATE lists SET title = 'Wishlist' WHERE id = ?").run(l.id);
    }
  },
  // Everyone gets a wrapping paper (shared/papers.ts). The papers go round in the order people joined, so
  // nobody shares one until all twelve are taken. ribbon is '' for the one the paper comes with.
  (db) => {
    db.exec("ALTER TABLE users ADD COLUMN paper TEXT NOT NULL DEFAULT ''; ALTER TABLE users ADD COLUMN ribbon TEXT NOT NULL DEFAULT '';");
    const papers = ["stars", "sprigs", "stripes", "dots", "gingham", "scallops", "zigzag", "trees", "moons", "check", "lemons", "waves"];
    const users = db.prepare("SELECT id FROM users ORDER BY created_at, rowid").all() as { id: string }[];
    users.forEach((u, i) => db.prepare("UPDATE users SET paper = ? WHERE id = ?").run(papers[i % papers.length], u.id));
  },
  // Wishes from before a pasted link brought its picture with it: the server reads each one's store page once and
  // adds the picture (server/src/pictureFills.ts). Only the wishes here now, so a picture someone takes off stays off.
  `
  CREATE TABLE picture_fills (
    item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE
  );
  INSERT INTO picture_fills (item_id)
    SELECT i.id FROM items i JOIN lists l ON l.id = i.list_id
    WHERE i.image = '' AND i.links != '[]' AND i.removed_at IS NULL AND l.archived = 0;
  `,
  // Plans (server/src/plans.ts): who's coming to a potluck or a trip and what everyone brings. Nothing here points at
  // lists, items or claims. plan_people is someone's place on one plan: user_id for someone with an account (or someone
  // looked after), else a name. plan_keys lets someone without an account back in, from the browser they joined in.
  // plan_bringing.need_id is null for something that wasn't on the list; plan_own.for_id is null for what everyone packs.
  `
  CREATE TABLE plans (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    starts_on TEXT NOT NULL DEFAULT '',
    ends_on TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '',
    too_much_last_time TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );
  CREATE INDEX plans_owner ON plans(owner_id);
  CREATE UNIQUE INDEX plans_link ON plans(link) WHERE link != '';
  CREATE TABLE plan_people (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    paper TEXT NOT NULL DEFAULT '',
    added_by TEXT REFERENCES plan_people(id) ON DELETE SET NULL,
    food TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE (plan_id, user_id)
  );
  CREATE INDEX plan_people_user ON plan_people(user_id);
  CREATE INDEX plan_people_added_by ON plan_people(added_by);
  CREATE TABLE plan_keys (
    person_id TEXT NOT NULL REFERENCES plan_people(id) ON DELETE CASCADE,
    key_hash TEXT NOT NULL,
    PRIMARY KEY (key_hash, person_id)
  );
  CREATE INDEX plan_keys_person ON plan_keys(person_id);
  CREATE TABLE plan_needs (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    qty INTEGER NOT NULL DEFAULT 1,
    asks INTEGER NOT NULL DEFAULT 0,
    added_by TEXT REFERENCES plan_people(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX plan_needs_plan ON plan_needs(plan_id);
  CREATE TABLE plan_bringing (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    need_id TEXT REFERENCES plan_needs(id) ON DELETE SET NULL,
    what TEXT NOT NULL DEFAULT '',
    qty INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
  CREATE INDEX plan_bringing_plan ON plan_bringing(plan_id);
  CREATE INDEX plan_bringing_need ON plan_bringing(need_id);
  CREATE TABLE plan_bringers (
    bringing_id TEXT NOT NULL REFERENCES plan_bringing(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES plan_people(id) ON DELETE CASCADE,
    PRIMARY KEY (bringing_id, person_id)
  );
  CREATE INDEX plan_bringers_person ON plan_bringers(person_id);
  CREATE TABLE plan_own (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    for_id TEXT REFERENCES plan_people(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    added_by TEXT REFERENCES plan_people(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX plan_own_plan ON plan_own(plan_id);
  CREATE INDEX plan_own_for ON plan_own(for_id);
  CREATE TABLE plan_packed (
    own_id TEXT NOT NULL REFERENCES plan_own(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES plan_people(id) ON DELETE CASCADE,
    PRIMARY KEY (own_id, person_id)
  );
  CREATE INDEX plan_packed_person ON plan_packed(person_id);
  CREATE TABLE plan_after (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('forgot', 'extra')),
    what TEXT NOT NULL,
    by_id TEXT REFERENCES plan_people(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX plan_after_plan ON plan_after(plan_id);
  `,
  // Prices are now read for every wish, whether or not someone is getting it (server/src/prices.ts), so every wish starts from
  // the same point: not read yet.
  "DELETE FROM price_checks;",
  // Everyone whose list a wish has been on, once it's been on more than one (partners): none of them ever sees who is
  // getting it. It takes the place of items.was_also_list_id, which held only the latest list it came off, and nothing
  // once that list was deleted. That column stays, unused, so the version before this one still runs on this database.
  `
  CREATE TABLE item_owners (
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, user_id)
  );
  INSERT INTO item_owners (item_id, user_id)
    SELECT DISTINCT i.id, l.owner_id FROM items i JOIN lists l ON l.id IN (i.list_id, i.also_list_id, i.was_also_list_id)
    WHERE i.also_list_id IS NOT NULL OR i.was_also_list_id IS NOT NULL;
  `,
  // Something to open in Wishy: what's inside a gift (a gift card's code, a link or a note), encrypted (server/src/codes.ts).
  // to_id is the person it was wrapped for and the only one who can open it. by_id is whoever wrapped it, null once
  // they've deleted their account. told_at is when its person was told it's there. The dates are the app's own days.
  `
  CREATE TABLE openings (
    claim_id TEXT PRIMARY KEY REFERENCES claims(id) ON DELETE CASCADE,
    to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    inside TEXT NOT NULL,
    told_at TEXT,
    opened_on TEXT,
    reminded_on TEXT
  );
  CREATE INDEX openings_to ON openings(to_id);
  `,
  // Plans get a time and a place, people who've been invited and haven't said ('asked') or can't come ('no'), and things the
  // organizer has asked someone to bring. plan_people.calendar is the secret address of their copy for a calendar app
  // (server/src/planCalendar.ts). plan_news is what to tell the organizer about next (server/src/planNotices.ts): who said
  // they can't come, isn't bringing something anymore or said no to being asked. `who` is their name then, since they may be gone.
  `
  ALTER TABLE plans ADD COLUMN starts_at TEXT NOT NULL DEFAULT '';
  ALTER TABLE plans ADD COLUMN place TEXT NOT NULL DEFAULT '';
  ALTER TABLE plan_needs ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE plan_own ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE plan_people ADD COLUMN coming TEXT NOT NULL DEFAULT 'yes' CHECK (coming IN ('yes', 'asked', 'no'));
  ALTER TABLE plan_people ADD COLUMN calendar TEXT NOT NULL DEFAULT '';
  UPDATE plan_people SET calendar = lower(hex(randomblob(16)));
  CREATE UNIQUE INDEX plan_people_calendar ON plan_people(calendar) WHERE calendar != '';
  CREATE TABLE plan_asks (
    id TEXT PRIMARY KEY,
    need_id TEXT NOT NULL REFERENCES plan_needs(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES plan_people(id) ON DELETE CASCADE,
    qty INTEGER NOT NULL DEFAULT 1,
    state TEXT NOT NULL DEFAULT 'asked' CHECK (state IN ('asked', 'no')),
    told_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX plan_asks_need ON plan_asks(need_id);
  CREATE INDEX plan_asks_person ON plan_asks(person_id);
  CREATE TABLE plan_news (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('cant', 'drop', 'no')),
    person_id TEXT REFERENCES plan_people(id) ON DELETE SET NULL,
    who TEXT NOT NULL,
    need_id TEXT REFERENCES plan_needs(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );
  CREATE INDEX plan_news_plan ON plan_news(plan_id);
  CREATE INDEX plan_news_person ON plan_news(person_id);
  CREATE INDEX plan_news_need ON plan_news(need_id);
  `,
  // Gift cards and vouchers people keep to use later (server/src/cards.ts), and who has each one. `inside` is how to use
  // it, encrypted. added_by is someone who added it for others and can still correct it. openings.kept says that what was
  // opened has been put with its person's cards, so one they take off theirs doesn't come back. A card_photos row is one
  // photo of a card, encrypted too. It has no card_id until the form it was added in is saved.
  `
  CREATE TABLE cards (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    remaining INTEGER NOT NULL,
    use_by TEXT,
    from_name TEXT NOT NULL,
    inside TEXT NOT NULL,
    added_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    used_up_on TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE card_people (
    card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (card_id, user_id)
  );
  CREATE INDEX card_people_user ON card_people(user_id);
  CREATE TABLE card_photos (
    id TEXT PRIMARY KEY,
    card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,
    added_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX card_photos_card ON card_photos(card_id);
  ALTER TABLE openings ADD COLUMN kept INTEGER NOT NULL DEFAULT 0;
  `,
  // When an item last went on a list: added, published from a draft, or put on a partner's list too. The weekly email
  // goes by it, since an item can be made long before anyone else sees it. One listed before this goes by created_at.
  `
  CREATE TABLE item_listed (
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    listed_at TEXT NOT NULL,
    PRIMARY KEY (item_id, list_id)
  );
  `,
];

export function openDb(path: string): DB {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const { user_version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  for (let v = user_version; v < MIGRATIONS.length; v++) {
    tx(db, () => {
      const m = MIGRATIONS[v];
      if (typeof m === "string") db.exec(m);
      else m(db);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
  return db;
}

/**
 * Runs fn in one write transaction. node:sqlite is synchronous, so nothing else interleaves. Inside
 * a transaction already, fn joins it (takeIdea calls addOffList, and both need one).
 */
export function tx<T>(db: DB, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export const newId = () => randomBytes(12).toString("base64url");
