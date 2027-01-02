# CLAUDE.md

Wishy: wishlists for birthdays, Christmas and other occasions, for the owner's family and friends. README.md says how it's built and
deployed.

## Commands

```bash
npm install
npm run dev:api      # API on :8787, emails printed instead of sent
npm run dev:web      # app at http://localhost:5173/wishy/
npm run verify       # tsc, vitest, vite build, removed decision marks, git status: run it before every commit
```

## Avoiding merge conflicts

**End a PR body with `Model:` and `Effort:` lines** for the session that did most of the work
(`get_session`). Leave out one you can't read or are told not to write.

Several branches change this app at once, and they keep colliding in the same few places.

- **Merge `origin/main` into your branch before you start and again right before you push**
  (`git fetch origin main && git merge origin/main`), then run `npm run verify`. Small, short-lived
  branches conflict far less than big ones; ship a feature as soon as it works.
- **Migrations**: every branch adds its migration at the end of `MIGRATIONS` in `server/src/db.ts`,
  and its hash at the end of `SHIPPED` in `server/test/migrations.test.ts`, so two branches always
  conflict in both. When it happens, keep main's entries first and yours after them, as separate
  entries. Never merge them into one or reorder.
- **Open every PR against `main`, never against another PR's branch**: a PR based on a branch that has
  already merged merges into that branch, and its work never reaches `main`. The pre-push hook
  (`.githooks/`, set up by `npm install`) refuses a push to a branch whose PR already merged; put the
  commits in a new PR instead.
- **Turn on auto-merge once the PR is open** (`gh api -X PUT repos/fdsimms/wishy/pulls/{n}/ccr/auto_merge
  -f merge_method=merge`) so it merges once CI is green, unless the owner has an open question or
  asked to see it first. Turn it off before asking one later. If GitHub refuses, say so; never
  merge by hand.
- **Adding a column to `items`** means editing every statement that lists its columns: the INSERTs and
  UPDATE in `server/src/actions.ts` (`addItem`, `addItems`, `updateItem`), the SELECTs and
  `ItemRow` in `server/src/views.ts`, plus `shared/types.ts`. Search for `INSERT INTO items` and
  `FROM items` so none is missed. Those long lines are where two branches collide, so after a merge
  check that the result has both branches' columns.
- **`web/src/screens/ListScreen.tsx` is the busiest file.** Put new UI in its own component or file
  (`web/src/sheets/`, `ui.tsx`) and keep edits to the big screen to a line or two, instead of reworking
  the `row` function or the list's derived values.
- After resolving a conflict, read the merged code, not just the markers: both sides often add a new
  filter or count that the other side's new code also needs (for example, anything that counts
  `view.items`). Then `npm run verify`.

## Model and effort

**Before starting a task, judge whether this session's model and effort fit it** (the owner's choice, 2 January
2027). If they're clearly wrong, say which to switch to and why in a line, then wait for the switch or a go-ahead.
If they fit, start without mentioning it. Never suggest a change of only one effort level on the same model
(e.g. Sonnet low to Sonnet medium). Speak up again if the task turns out much bigger than it looked. In a
scheduled or unattended session, don't wait. Look the current setting up with `get_session` where there is one,
and if you can't tell what it is, don't guess.

## Rules

- **A list's owner never sees gift information before the gift's day** (`claims.reveal_on`, the day after the
  occasion it's for, set when it's taken: `server/src/occasions.ts`): claims, who's getting
  what, gifts not on the list, ideas. Anything new that carries gift information asks
  who owns the list, `wasTheirs` (a wish that is or was on their list too) and `ownsList` (a gift also for them), all in
  `server/src/views.ts`, and gets a case in `server/test/visibility.test.ts`. That includes
  indirect leaks: an error the owner can trigger must not reveal that something was bought
  (`updateItem` accepts a lower quantity rather than refusing for that reason), and emails must
  never tell an owner about their own gifts. Comments between gifters are stricter still: the owner
  never gets them, even after it (`listView`, `server/test/comments.test.ts`).
  When a feature gives an item or gift a second owner or recipient, that person is an owner too: add
  cases for them on every view they reach as a gifter (the other person's list, Home's counts, Your
  shopping, emails), not only their own list (`wasTheirs`).
- **What's inside a gift to open in Wishy (a gift card's code, a link, a note) goes only to the person it's for**, on the day
  itself, and back to whoever wrapped it until it's opened. It's encrypted, and only `server/src/openings.ts` and `cards.ts` are given the
  key: never read it in `views.ts`, an email, a notification or an MCP tool. It's only ever in the answer to a POST, because the app keeps every GET's answer on
  the device (`web/src/offline.ts`). Until it's opened, its person is told who it's from and nothing else (`server/test/openings.test.ts`).
  Once opened it's one of their gift cards and vouchers (`cards.ts`), where how to use it (photos too: one can show the code, so they're
  never kept with the pictures on wishes) goes only to the people who have it, and to
  whoever added it for them until one of them changes it. How much is left goes only to the people who have it (`server/test/cards.test.ts`).
- **Plans are separate from wishlists, because people without an account see them.** Anyone with a plan's link can join
  it, so nothing a plan answers with may come from a list, a gift or an account beyond someone's name and paper, no email
  addresses included. Their rules are in `server/src/plans.ts` (everything but the link's own invite goes through `onPlan`); anything new gets a case in
  `server/test/plans.test.ts`. The plan pages show who you are from `view.me`, never `useMe()`, which a guest doesn't have.
- **"Fill in" fetches whatever a person pastes**, so `server/src/preview.ts` refuses private
  addresses inside the connection's own DNS lookup (Fly's internal network is one). Any new
  server-side fetch of a user-supplied address goes through `fetchPreview`'s guard.
- **Every route that changes something checks permission in `server/src/actions.ts`** (a plan's in `plans.ts`), not in the
  web app. The app hides buttons; the server decides.
- **A screen, count, email or MCP tool that says what another code path decides calls that path's function**, never a
  second copy of the rule. When a rule gains an input, make the parameter required, so every caller has to decide.
- **Node runs the server's TypeScript directly** (type stripping): imports use `.ts` extensions,
  type-only imports use `import type`, and no enums, namespaces or constructor parameter properties.
- **Migrations** (`server/src/db.ts`) are append-only once deployed: `server/test/migrations.test.ts`
  fails when a shipped one is edited, moved or has a new one put before it.
- **"The owner's choice" in a comment or doc marks a decision: ask before changing what it describes.** When the owner
  picks between options and a later session could undo it without noticing, leave a mark at the site: what was picked,
  what was turned down, and the date. `npm run verify` prints any such line your branch removes.
- **Mock up a new screen or a layout change and let the owner pick before building it.** Send the mock as an HTML file in
  the chat, not as an Artifact unless they ask (the owner's choice, 30 December 2026, over publishing an Artifact: the account ran out of room for them).
  The PR says `Mock: <shown and picked>` or `Mock: skipped, <why>`.
- **This repo is public.** No real person's name, email or story in code, tests, docs, commits or PRs. Use made-up ones.
- Tests run the real app over an in-memory database (`server/test/helpers.ts`). The web app has no
  tests; verify a UI change in a browser against `npm run dev:api`.
- **Copy is plain and friendly, because older relatives use it.** Wishy replaces a family's email
  threads, and some of the family aren't comfortable with apps. Write the way you'd explain it to a
  parent: say what happened and what to do. No jokes, idioms or metaphors ("up for grabs", "spoken
  for", "the sleigh is empty", "Shh!"); use the plain word ("available"). Buttons and labels say exactly
  what they do ("I bought it", "I'm not getting it"). A field marked optional says "(optional)" in
  its label; its placeholder or hint holds only an example ("e.g. 30.00") or what it's for. A little warmth is fine ("Merry Christmas!").
  The moments that move (a gift being wrapped or opened, confetti) aren't copy, and they stop for anyone with
  reduced motion turned on.
- **American English** in everything a person reads, including examples and placeholders: "Mom",
  not "Mum"; "days until Christmas", not "sleeps". No em dashes. Same for commit messages and PR
  descriptions. People's own names for each other (a user who calls themselves "Mum") are theirs.
- **One fact per line; never join facts with a dot ("Christmas 2026 · 7 of 7 still available").** Joined
  on one line they wrap mid-phrase on a phone. Give each fact its own line (name, what it is, the count),
  or a badge, and render each optional part only when it exists instead of `.join(" · ")`. If that feels
  like too many lines, drop a fact. `WishRow` (`web/src/WishRow.tsx`) takes a row's facts as a list and gives
  each its own line. A byline that can't wrap (a comment's "You · Dec 3, 10:00 AM") is the exception.
- **Wrapping paper is the only decoration.** Everyone has a paper and a ribbon (`shared/papers.ts`, given out in
  turn by the server and changeable), and it's what says who something is for: their list's header, their tile on
  Home, the gifts people get them. A gift's picture says how far along it is: a dashed outline once picked, their
  paper once bought, paper and ribbon once wrapped (`GiftPic`, `web/src/papers.tsx`; what to draw is `wrapOf`). On a plan, a
  paper says who's bringing something, and everyone's side by side is the plan itself (`PaperStrips`, `web/src/PlanParts.tsx`).
  The page around it stays plain: a white ground, ink, one gray, hairlines between rows, no boxes around things and
  no shadow except on what floats (menus, messages). A callout is a gray panel. Don't add a second pattern, a
  new color or a seasonal look: every new bit of decoration makes the papers mean less.
- **Black is the main action, and a screen has one.** `.btn.primary` is the one thing to do on a page or sheet (a
  callout waiting for an answer has its own). `.btn` is gray, for an action repeated on every row or beside others.
  `.ghost` is underlined text, for the small ways out and back. A picked choice (`.seg`) has a 2px ink outline and
  bold words. Red is the heart on a wish someone really wants, and warnings and deleting; nothing else has a color
  of its own. A list's tabs are underlined (`ListTabs`). Less-used actions go behind one labeled `MoreMenu`
  ("More for Mom") rather than a row of buttons. A sheet has one action, pinned at its bottom (`Sheet`).
- **Reuse the shared pieces**: `WishRow` for a wish, `GiftRow` for a gift you're giving, `GiftProgress` for where a gift
  is, `PeoplePicker` for picking people, `Nothing` for an empty page, `Icon` for icons (emoji are never interface).
  A wish with no picture gets a drawing guessed from its name (`web/src/wishIcon.tsx`). A bar's length always matches the number
  next to it. Type and spacing come from the scales at the top of `web/src/styles.css` (`--fs-*`, one typeface, a
  4px grid `--s-*`); use them instead of new values.
- **Nothing waits on the server without showing it.** A page draws its own shape until its answer is here
  (`web/src/skeletons.tsx`; plans in `planSkeletons.tsx`, sheets in `sheetSkeletons.tsx`), built from the page's own classes:
  the words, buttons and tabs that never change are real, names and papers come from the last answer (`seenAnswer`), and
  only what's still loading is gray (`Words`). Change a page's layout and change its shape. Home's is also written out in
  `web/index.html`. What's inside a gift or a card is always gray: it's never kept. A pressed `.btn` gets its ring by
  itself (`web/src/pressed.ts`); words that say what's happening ("Adding…") get the `waiting` class.
- **Check a UI change at 320px, at 390px, on a wide window, in dark mode and with large text** (`html { font-size:
  24px }`). A row's button moves under its words when there isn't room (`.wish` in `styles.css`), so don't give a row
  a fixed width.
