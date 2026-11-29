# CLAUDE.md

Wishy: Christmas wishlists for the owner's family and friends. README.md says how it's built and
deployed.

## Commands

```bash
npm install
npm run dev:api      # API on :8787, emails printed instead of sent
npm run dev:web      # app at http://localhost:5173/wishy/
npm run verify       # tsc, vitest, vite build, git status: run it before every commit
```

## Rules

- **A list's owner never sees gift information before the reveal date**: claims, who's getting
  what, gifts not on the list, ideas. Anything new that carries gift information goes through
  `seesGifts` (`server/src/views.ts`) and gets a case in `server/test/visibility.test.ts`. That
  includes indirect leaks: an error the owner can trigger must not reveal that something was bought
  (`updateItem` accepts a lower quantity rather than refusing for that reason), and emails must
  never tell an owner about their own gifts. Comments between gifters are stricter still: the owner
  never gets them, even after the reveal date (`listView`, `server/test/comments.test.ts`).
- **"Fill in" fetches whatever a person pastes**, so `server/src/preview.ts` refuses private
  addresses inside the connection's own DNS lookup (Fly's internal network is one). Any new
  server-side fetch of a user-supplied address goes through `fetchPreview`'s guard.
- **Every route that changes something checks permission in `server/src/actions.ts`**, not in the
  web app. The app hides buttons; the server decides.
- **Node runs the server's TypeScript directly** (type stripping): imports use `.ts` extensions,
  type-only imports use `import type`, and no enums, namespaces or constructor parameter properties.
- **Migrations** (`server/src/db.ts`) are append-only once deployed.
- Tests run the real app over an in-memory database (`server/test/helpers.ts`). The web app has no
  tests; verify a UI change in a browser against `npm run dev:api`.
- **Copy is plain and friendly, because older relatives use it.** Wishy replaces a family's email
  threads, and some of the family aren't comfortable with apps. Write the way you'd explain it to a
  parent: say what happened and what to do. No jokes, idioms or metaphors ("up for grabs", "spoken
  for", "the sleigh is empty", "Shh!"); use the plain word ("available"). Buttons and labels say exactly
  what they do ("Mark as bought", "I'm not getting it"). A little warmth is fine ("Merry Christmas!").
  The festive visuals (confetti, snow, the wrapped-gift cards, the reveal-day boxes) aren't copy, and
  they stop for anyone with reduced motion turned on.
- **American English** in everything a person reads, including examples and placeholders: "Mom",
  not "Mum"; "days until Christmas", not "sleeps". No em dashes. Same for commit messages and PR
  descriptions. People's own names for each other (a user who calls themselves "Mum") are theirs.
- **Looks like one designer made it.** Flat surfaces with hairline borders, no shadows except on
  things that float (sheets, messages). Each color has one job: green is something you can do or
  something still available; red is what's yours (your gifts, wrapped) and warnings or deleting;
  other people's gifts are ink and gray. The display font is for page titles and the name only.
  Icons come from `Icon` in `web/src/ui.tsx`; emoji are never interface. Buttons are primary,
  secondary or ghost (`.btn`), nothing custom. A sheet has one action, pinned at its bottom
  (`Sheet`); people are picked with `PeoplePicker`; where a gift is goes through `GiftProgress`.
  A bar's length always matches the number next to it. The festive parts (wrapped gifts, reveal day, confetti, snow) are
  moments, so don't add more wallpaper. Type and spacing come from the scales at the top of
  `web/src/styles.css` (six sizes `--fs-*`, three weights, a 4px grid `--s-*`); use them instead of new values.
