# Wishy

Wishlists for birthdays, Christmas and other occasions, for family and friends, at [frankiesimms.com/wishy](https://frankiesimms.com/wishy/).

- Keep one wishlist all year, with links, prices, notes and how much you want each thing. Paste a link and the
  name, price and picture fill in from the store's page, without replacing anything you've typed (the Wishy server reads the page, so
  the store sees the server, not you; some stores, Amazon especially, refuse and you type it).
- Everyone has a wrapping paper. It's on their list, on their tile on Home and on the gifts people get them, so you can
  tell at a glance who something is for. A gift's picture shows how far along it is: dashed once you've picked it, in
  their paper once it's bought, with a ribbon once it's wrapped. New people are given one in turn; choose another
  under "Your wrapping paper" on your list or from the account menu, and whoever looks after a list can choose its
  person's. (`shared/papers.ts`, `server/src/papers.ts`, `web/src/papers.tsx`, `server/test/papers.test.ts`.)
- A wish with no picture gets a small drawing of what its name says it is, or a plain gift when Wishy can't tell
  (`web/src/wishIcon.tsx`, `server/test/wishIcon.test.ts`). Wishes from before pasted links brought a picture have
  their store pages read once by the server, 25 an hour, to add one. Stores that refuse leave the drawing.
  (`server/src/pictureFills.ts`, `server/test/pictureFills.test.ts`.)
- Add your own picture to an item ("Add picture" in the item's sheet), from your photos or the camera. The
  app shrinks it to a small JPEG, which also drops the location stored in the photo, and the server keeps it
  in the database. Only people who can see the item can load it (a draft or an item kept from someone
  stays hidden from them), and one that no item uses is deleted after a day.
- Choose who can see it, one by one or by a group you saved ("Family"). New people get an email
  that signs them in and opens your list. It comes from you ("Frankie (via Wishy)"), and a reply
  reaches you, so it reads like a note rather than an advert. The app also offers a message to
  text them yourself, in case the email lands in Promotions or spam.
- Turn on automatic sharing for a group and everyone in it sees everyone else's lists, including
  new ones, with nothing to set up per list. Whoever made the group edits it and can invite people to it by email (no list
  needed first); anyone in it can leave. Someone put in a group sees its lists right away, but their own lists are shared with it only once they tap "Join and share my lists" (so nobody can read a person's lists by adding them to a group). Lists you shared by hand stay shared if you leave.
- Keep an item for only some of the people a list is shared with (Edit item, "Who can see this?"),
  like something for the house you only want your wife to see. To everyone else it isn't there: not
  on the list, not in the "x of y still available" counts, and trying to take it says what it says
  for an item that's been removed. Only you see who it's for. If you narrow an item someone had
  already said they're getting, they're emailed that it came off the list for them, and your screen
  doesn't change, so it can't tell you they had.
- Keep an idea as a draft while you're still deciding ("I'm still deciding" on an item, like a water
  bottle you want to research first). Only you see drafts: they're in their own "Drafts" section,
  not on the list for anyone else, not in the counts, and nobody can take one. "Add to my list" puts
  one on the list. Turning something already on your list back into a draft takes it off for whoever
  was getting it, who's emailed like for any removed item.
- Say the dates gifts are for (Edit list): your birthday (month and day, no year), Christmas (on unless you turn it
  off) and others you add, once or every year (a wedding, a housewarming). Whoever takes a gift says what it's for
  ("What's it for?"), or "Just because" and picks the day you see it, within a year. You see who got you what the day
  after that occasion, and a wish you've had all of leaves your list for everyone. The date is kept on the gift when
  it's taken, so changing your dates later never uncovers one. (`server/src/occasions.ts`,
  `web/src/sheets/ForSheet.tsx`, `server/test/occasions.test.ts`.)
- Add things one at a time, or tap "Add several" and paste a pile, one per line (`Wool socks $30`;
  a pasted link becomes the item's link). Prices are dollars only: the box takes digits and a
  decimal point, nothing else.
- Make a list for someone who won't use Wishy themselves, like a young child or a grandparent (Groups and
  sharing, "Make a list for someone else"). You add to it and share it, and, unlike an owner, you see
  what's been bought for them, like everyone you share it with. They never get a sign-in email. Others can look
  after it too (Edit list, "Who looks after"), and "Take them off
  Wishy" deletes it.
  Use it to plan gifts for someone who hasn't joined yet (what you're buying, ideas, comments); none of that
  reaches them. "Invite them to Wishy" (Edit list) emails them an offer, and nothing changes until they accept it
  while signed in with that address. Then the list is theirs, folded into the one they already have. The people who looked after it stay on it as people it's shared with, so they keep their gifts
  and comments but stop seeing what's been bought for the new owner until each gift's occasion has passed, and ideas saved
  for them stay private to whoever saved them. (`acceptKept` in `server/src/actions.ts`, `server/test/takeover.test.ts`.) If the only person looking after it deletes their account, it goes too.
- Give one gift to several people, like Mom and Dad, or the whole family. In "A gift not on the list", "Is it for
  anyone else too?" picks the others (from the lists you can see; "Pick everyone" picks them
  all). It shows on each of their lists, under each of them in Shopping (counted once in the total, and split
  evenly in each person's), and each of them sees it after the occasion. Any one of them can check it off as
  thanked. (`claim_also`, `addOffList` in `server/src/actions.ts`, `server/test/together.test.ts`.)
- Keep a gift not on the list to yourself. "Who can see it?" in "A gift not on the list", or in its Details, picks
  "Everyone but" the people it's for, or "Only me": then nobody else giving to them sees it, not even whoever looks
  after the list, and nobody can join it. The people it's for still see it after the occasion. Anyone splitting it
  sees it too. (`privateHiddenFrom` in `server/src/views.ts`, `server/test/visibility.test.ts`.)
- Put an item on two lists with a partner. One of you asks someone you share lists with (Groups and sharing, "Partner") and the other
  says yes. Then "Also put this on their list" in Edit item shows it on both lists, in a place of its own on each. It's
  one item: whoever takes it, it's taken on both, and either of you can change it. Who sees it and drafts
  belong to the list it began on, so a shared item can't be a draft or kept for only some people. Taking it off your list leaves it on theirs, with its
  gifts; removing the partner puts each item back on the list it began on. Whoever watches the second list is emailed when an item goes onto it. (`shareWithPartner`, `handOver` in
  `server/src/actions.ts`, `server/test/together.test.ts`.) Everyone whose list an item has been on is remembered, so none of
  them is ever shown who is getting it, even after a change of partner (`item_owners`, `wasTheirs` in `server/src/views.ts`).
- Send something to open: a gift card's code, a link, or just a note (a promise, like a weekend of babysitting). "Send
  something to open" is under Your gifts on someone's list, under "More for" them on Shopping, and in the details of a gift
  that is a gift card or tickets. It counts as a gift like any other, already bought and wrapped. Its person sees it on the day itself,
  not the day after: they get an email from 9 AM (and a notification, if that's on) saying only who it's from, and it's at
  the top of Home and of their list, in the giver's paper. If it's a wish from their list, the wish stays there until they open it, so it doesn't give it away. They tear the paper off with a finger or press "Open it", and
  scratch off the code or press "Show the code". From then on it's with their gift cards and vouchers (below), so the code is there when they're in the store.
  A gift card can have the website to use it on, and a link or a note can say how many times it can be used (a book of 10 vouchers).
  The giver can change what's inside until it's opened, sees on Shopping when it was, and can send a
  reminder after a week. Only the person it's for ever gets what's inside (and whoever wrapped it, until it's opened):
  not the others buying for them, not an email, and not Claude. It's encrypted in the database. It's only for someone who signs in to Wishy themselves,
  and Wishy can't check that a code works. (`server/src/openings.ts`, `server/src/codes.ts`, `web/src/sheets/WrapSheet.tsx`,
  `web/src/sheets/OpenSheet.tsx`, `server/test/openings.test.ts`.)
- Keep your gift cards and vouchers together ("Gift cards and vouchers" on Home): what's left on each, the last day to use
  it, who it's from, and how to use it (a website, a code, a note like "The book is in the desk drawer", and up to six photos, like the front and back). What you open in
  Wishy goes there by itself, and "Add one" is for the ones on paper or in an email. Each is dollars, several uses or one
  use, and "I used one" or "I spent some of it" keeps count. Used up ones fold away at the bottom.
  Several people can have the same one, like Mom and Dad's book of vouchers: "Share it" puts it on their page too, and
  what either uses comes off for both. You can also add one straight to someone you gave it to. They're emailed that it's there, see it
  right away (it isn't a surprise, unlike something to open), and you can fix what you put in it until one of them changes it. You're never
  told how much they've used. The code, the website, the note and the photos are encrypted, and only sent to someone who has it (or whoever added it, while they can still fix it) when they open it.
  (`server/src/cards.ts`, `web/src/screens/Cards.tsx`, `web/src/sheets/CardSheet.tsx`, `web/src/CardPhotos.tsx`, `server/test/cards.test.ts`.)
- Say your sizes (shirt, pants, shoes and so on), what you like and what not to get ("Your sizes and likes" on your list). Everyone who can
  see one of your lists sees it at the top of the list and on their Shopping page. Whoever looks after
  someone's list can fill it in for them.
- Everyone else marks what they're getting or have bought, splits a gift with others, records
  gifts that weren't on the list, and suggests ideas. Someone else's list comes in three tabs (`ListTabs`):
  Wishes (what's on it, with what others are getting and ideas folded underneath), Your gifts (everything
  you're getting them, wishes and gifts not on the list, with your budget for them) and Comments. Each wish on the Wishes tab is a short row (its picture, name, the start of its note, who's getting
  it and one button); tapping the row opens the whole wish, with its links, Check price now and every other button
  (`web/src/WishRow.tsx`, `web/src/sheets/WishSheet.tsx`). Whoever looks after a list has "Edit this wish" there. Each gift
  has one button for its next step ("I bought it", "It arrived", "It's wrapped"), and tapping the gift opens its details for
  the rest (how you're getting it, what you paid, tracking). Shopping is the Your gifts tab for
  everyone (`GiftsFor`, `GiftRow`), so a gift is moved along from whichever page you're on. Home says under
  each person what's left to do for them, and puts the people with something left first.
- Keep gift ideas for yourself: on Shopping, "Add an idea" under anyone you know saves a name,
  link, price and note that only you can see (the person it's about never does, and neither does
  anyone else). "I'll get this" turns it into a gift you're getting on their newest list you can see,
  like a gift that wasn't on the list. On someone's list, "Add an idea" asks who can see it: only you, or
  everyone giving to them. Both kinds are together under "Ideas" on their list.
- Gifters can leave comments on a list to plan together ("Should we all split the bike?"). The
  home screen shows how many are new.
- Draw names, like Secret Santa: in a group you made ("Draw names" in Groups and sharing), for Christmas or another
  occasion with its date. Everyone gets one other person to buy for, with an optional amount to spend, pairs who
  shouldn't draw each other (a couple), and anyone in the group left out of it. Each person is emailed whose name they
  drew and sees it on their home screen. Nobody sees anyone else's, not even whoever ran it. Nobody draws the same
  person as last time if it can be helped. It can be drawn again or called off. When someone joins the group, leaves it
  or is left out after the draw, Home tells whoever runs it (and an email does, when someone leaves by themselves), and
  "Fix the names" gives as few people as possible a new name and emails only them.
  (`server/src/draws.ts`, `server/test/draws.test.ts`.)
- Home counts down to whatever comes next, yours or for someone whose list you see, with a little gift for each one
  you're getting: dashed, in its person's paper, or wrapped (`web/src/Hero.tsx`). A birthday or another occasion coming
  up is under the person's tile. Groups, drawing names, lists you look after and your partner are on a page of their
  own, "Groups and sharing", from the bottom of Home (`web/src/screens/Groups.tsx`).
- Check a wish's price before buying: on someone else's list, a wish with a link has "Check price now". The server reads
  the store's page again and says today's price next to the one on the list, and whether the store says it's in or out
  of stock. It changes nothing on the list, and it needs no new setup (`POST /api/items/:id/check`,
  `web/src/PriceCheckButton.tsx`, `server/test/pricecheck.test.ts`). Some stores refuse, and it then says to open the link.
- Hear when a gift costs less. Once a day the server reads the store page of every wish with a price and a link, and emails
  the people who said they're getting one and haven't bought it (and notifies, if that's on) when it's at least 5% and $1
  below the price on the list, what it cost when they said they're getting it, or the last drop they were told about.
  Only the people getting it are told, only until the gift's occasion, between 9 AM and 9 PM, and not for anyone who
  turned reminder emails off. Every wish is read the same way, whether or not someone is getting it. Drafts, removed
  wishes and lists put away aren't read. At most 25 pages a sweep, so a busy day is spread over the hourly sweeps (up to
  300 pages a day). Stores that refuse (Amazon) are tried again the next day. (`server/src/prices.ts`,
  `server/test/prices.test.ts`.)
- Open Wishy with no signal, like in a store: a service worker (`web/public/sw.js`) keeps the app's own files, and the
  app keeps the last answer to each thing it read (`web/src/offline.ts`), so Home, Shopping and the lists you opened
  still show, under a "No connection" note. Nothing can be changed offline: those taps say they couldn't reach Wishy.
  The saved answers are on that device, and signing out, signing in as someone else or deleting an account empties them,
  so the next person on a shared phone doesn't find someone's gifts. Answers older than a month aren't shown.
- Get notifications on a phone or browser ("Notify this device" in the account menu, the circle with your paper at the top of Home; on an iPhone, Wishy has to be
  added to the home screen first). It tells you what the emails do: new things on a list you get "Email me about new
  wishes" for, and a new comment on a list you have a gift on or watch. Never the list's owner, and never anything about
  who is getting what. The message is encrypted to your device, so the push services (Apple, Google, Mozilla) can't read
  it. Off unless the server has VAPID keys (below), and the menu row doesn't appear then. (`server/src/push.ts`,
  `web/src/push.ts`, `server/test/push.test.ts`.)
- Collapse parts of a long page: on Home each group of shared lists, on Shopping each person, and on a list
  grouped by category each category. Tap the heading (or the arrow on a person's paper) to hide or show it. What you
  collapsed is remembered on that device (`web/src/collapse.ts`), and a collapsed group on Home still says when it has
  new comments.
- Say you're done buying for someone ("I'm done buying for Frankie" on their list, under Your gifts). Their tile on
  Home fades and moves to the end of its group (`web/src/People.tsx`). On
  their list the wishes still available fold under your own gifts, with "I'm still buying" to undo it,
  and on Shopping their gifts fold away at the bottom. If some of your gifts for them aren't
  marked as bought yet, it asks first and offers to mark them in the same step
  (`web/src/sheets/DoneBuyingSheet.tsx`). Only you see it: not the list's owner, not the other gifters.
- Get an email when someone adds to a list you're buying for ("Email me about new wishes"). It covers
  what went on the list after you turned it on, including a draft the owner then puts on the list, and
  leaves out anything kept from you. The server waits until the list has been quiet for 10 minutes and
  sends one email per list, so adding a pile of things is one email, not many (a check runs every 5
  minutes, `index.ts`). No emails while you're done buying; turning "done" off starts them again from
  that moment. The owner never learns who is watching.
- Give each item a category (Book, Clothing, Toy or game and so on, or your own, like "Records") when you add
  or edit it. It's optional. Lists, Shopping and Home can then be sorted and narrowed
  down once there's enough on them: a list by most wanted, price, name or category (gifters can also show just what's still available or
  what they're getting), Shopping by how far along each gift is, category or person, and the lists shared
  with you by name, what's still available or new comments. A list can also be grouped by category, with a
  heading over each group; a long one (12 or more wishes, in 3 or more categories with 3 or more in each on average) starts that way
  (`groupsByDefault` in `web/src/viewing.ts`). This only changes what that person sees.
- You can arrange your list so what you want most is at the top (More, "Arrange"): drag a wish, or use Up and Down.
- **You never see any of that on your own list** until after the occasion each gift is for. Everyone you shared
  with does.
- Then it's under "Gifts you got" on your list: a box to open for each new one, in its giver's paper (tap it, or tear it with a finger), then every gift by who gave it, with a
  box to check once you've said thank you. Only you see it.
- Gifts you've given move to "Gifts you gave before" on Shopping once their day has passed, by person, so you
  don't give the same thing twice.
- Shopping: everything you're getting for everyone, what it all comes to, your share of each price, whether each
  gift is ordered, arrived or wrapped, and a budget per person that only you see.
- Get around with the tab bar: Home, My list (your own list; Home when you have several), Plans and
  Shopping. It's at the bottom of a phone's screen and in the top bar on a wider one (`web/src/TabBar.tsx`).
- Plans are lists for something you're doing together, any time of year: a potluck, a camping trip, a moving day. A
  plan has a name, who's coming, what's needed, and if you like, a date, a time and a place, with a map and a way to put
  it in your own calendar. Tap "I'll bring it" beside anything on the
  list, and everyone sees who has it. Something like "Side dish" asks which dish. "Bring your own" is what each
  person packs for themselves, and only you see what you've checked. People can say what they can't eat. Your next plan
  with a date is on Home, with what you're bringing (`web/src/NextPlan.tsx`).
- Add things to a plan one after another, or paste a whole list with one thing on each line ("Folding chairs x6" says how
  many). "Edit the list" shows all of it as lines to type in, so you can rename, move, add and take off as many as you
  like and save them together. What others changed in the meantime is kept.
- Invite people already on Wishy to a plan, one by one or a whole group. They get an email, and the plan shows who's
  coming, who can't and who hasn't answered. Whoever is organizing it can also ask someone to bring something: they say
  if they can or can't, on Home or on the plan, and until they do the plan says it's waiting for them.
- Plans send a few emails. Whoever is organizing hears when someone can't come, isn't bringing something anymore, or says
  no to being asked, and people hear what they've been asked to bring. A few days before, everyone gets what they're
  bringing and what's still needed. Someone who joined with only the link has no email address here, so they see it all on
  the plan instead.
- Anyone with a plan's link can join it by typing their name, with no account. They see that plan and nothing else:
  no wishlists, gifts or email addresses. Whoever is organizing it can turn the link off or make a new one, take
  people off, and add someone who won't use the link, like a child. Starting a plan needs an account.
- After a plan, write down what you forgot and what you had too much of. "Same as Lake trip" then starts the next one
  with that list, the forgotten things on it, and a note of what there was too much of.
- Add a store's link from another app. On Android, Wishy is in the Share menu once it's on the home screen. An iPhone
  doesn't offer that to web apps, so your list has "Add a link": copy the link (Share, then Copy), open Wishy,
  tap it, and "Add a wish" opens with the link and fills in the name and price (`web/src/CopiedLinkButton.tsx`).
- Settle up a gift you split. Once it's bought, each of you says what you put in (the gift's Details, "What you put
  in"), and the gift's total is what you all said. Everyone's share is an equal part of that, so Shopping says who owes whom ("Sam owes you $15"), and either of you taps "Paid back". Only the people
  splitting a gift see any of it. (`server/src/settle.ts`, `server/test/settle.test.ts`.)
- Everyone has a list without making one: a blank "Wishlist" appears the first time they open the app. Nobody is
  emailed about it.
- Delete a list from Edit list. Anyone who had marked gifts on it gets an email listing them.
- Delete your account from the account menu. Your lists go (with the same email to anyone who'd
  marked gifts on them), you come off everyone else's lists and groups, gifts only you were getting
  become available again, and ones you were splitting stay with the others. Something you sent to open in Wishy stays with
  its person once its day has come. A deleted account is still in the
  daily copies of the database (below) until 14 newer ones have replaced them, about two weeks, and in Fly's snapshots of the
  volume for up to 5 days after that.
- A short tour, "How Wishy works", is offered on the home screen ("New to Wishy?", with "Take the tour" and
  "Not now") until someone has seen it or turned it down. It doesn't open over the app by itself. Eight steps, written for people who don't use many apps: make your
  list, share it, gifts stay a surprise, everyone's wrapping paper, pick a gift, Shopping. Each step after the first has a
  practice to try: its buttons work like the real ones ("Add a wish", the people to share with,
  "I'll get this", "I bought it"), but nothing in it is saved or sent. It opens again from the
  account menu.
- "Add to home screen" (the account menu, and Home) is a second tour of the same kind, for
  putting Wishy on a phone's home screen. It has iPhone and Android steps (picked from the phone,
  and changeable on the first step), each a picture of that screen to practice on: Share, "Add to Home
  Screen", "Add", then the new icon. It only shows on a phone or tablet that doesn't already have
  Wishy on its home screen, and nothing in it installs anything.
- "Hide gift details" (the account menu) blurs what a gift is and who is getting it, in case someone
  is looking at your screen: on Shopping and on other people's lists, including claims, gifts
  not on the list, ideas and comments. It is a choice for that device (kept in the browser, not on the
  server), stays on until you turn it off, and a bar at the top says so with a button to show them again.
- Use Wishy from an AI assistant like Claude or Gemini CLI (the account menu, "Advanced"). It gives the
  address to add as a connector (`https://wishy-api.frankiesimms.com/mcp`). The assistant then sends you to
  a Wishy page that asks "Let Claude use your Wishy?" (with the assistant's own name), after signing you in
  if you aren't. Once you allow it, the assistant can read your
  lists, the lists shared with you and your shopping, add to and change your list, mark and split gifts, set
  budgets, mark what you owe as paid back, and post and delete your own comments, as you.
  It sees exactly what you see, so it can't learn what anyone is getting you either. Nothing that emails
  people for its own sake is offered (invites, drawing names, deleting a list or the account); changing or
  removing an item someone is getting emails them, as it does in the app. "Advanced" lists what's connected,
  with "Disconnect". (`server/src/mcp.ts` holds the tools, `server/src/oauth.ts` the sign-in,
  `server/test/mcp.test.ts` the tests.)
- Days start at midnight New York time (`APP_TZ` in `fly.toml`).

Reminder emails follow each person's dates: to someone whose shared list is still empty in the six weeks before their
next occasion (at most twice), to gifters once a week with what's new on lists of people with something coming up, and
11 days before a gift's day to anyone who hasn't marked it as bought. The price-drop emails above follow the same
switch. None ever says anything about someone's own gifts, and the weekly one leaves out lists you get "Email me about
new wishes" emails for or are done buying for. Each has a link that turns them off without signing in, and the account
menu turns them off or back on. The server checks every hour (`server/src/reminders.ts`). `fly.toml` keeps one
machine running for that, since a suspended one runs no timers; the Wake workflow is only a backup.

Signing in is by email: a link, or a 6-digit code from the same email for when it's opened on
another device. It's invite-only. Only the addresses in `ADMIN_EMAILS`, and people someone has
shared a list with, can get a sign-in email. One address gets at most 5 an hour and 20 a day.

Asking for sign-in emails, and codes and passwords that aren't right, are also counted for each internet connection by the hour
(`server/src/limits.ts`), so nobody can keep trying them. The limits are far above what a houseful of people signing in at
once needs, and the link in a sign-in email always works.

People can also set a password (the account menu) to sign in with instead. Setting or changing it signs them out
everywhere but where they did it, disconnects any AI assistant they connected, and emails them that it was done
(`setPassword` in `server/src/auth.ts`).

## How it's built

- `web/`: the React app. GitHub Pages serves it at frankiesimms.com/wishy/ (`fdsimms.github.io` has
  the custom domain, so this repo's Pages site appears under it).
- `server/`: the API (Hono, SQLite through `node:sqlite`). It runs on Fly.io at
  `wishy-api.frankiesimms.com`, with the database on a Fly volume. Same domain, so the sign-in cookie
  works across the two.
- `shared/types.ts`: the API's response shapes, used by both.
- Some of the app's icons (`web/src/icons.ts`) are from [Lucide](https://lucide.dev). Its license notice is
  `web/public/licenses.txt`, published with the app.
- The rule that keeps gifts a surprise is in `server/src/views.ts` (who owns the list, `wasTheirs` and `ownsList`), and
  `server/test/visibility.test.ts` checks the owner's responses never contain gift details.
- Plans keep to their own tables, routes (`server/src/planRoutes.ts`), rules (`server/src/plans.ts`) and types
  (`shared/plans.ts`). They're the only part of the app that works without an account. A guest is known by a random key in a
  cookie (`wishy_guest`, stored hashed). `server/test/plans.test.ts` checks that a guest gets nothing else. The words
  for a plan's day and time come from `shared/planWhen.ts`, its calendar file from `server/src/planCalendar.ts`, and its
  emails are worked out in `server/src/planNotices.ts` (changes every 5 minutes, once nothing has changed for 10; reminders from 9 AM).

## Working on it

```bash
npm install
npm run dev:api       # the API on :8787; with no RESEND_API_KEY, emails are printed in this terminal
npm run dev:web       # the app at http://localhost:5173/wishy/
npm run verify        # typecheck, tests, build, then git status
```

To sign in locally, start the API with your address allowed:
`ADMIN_EMAILS=you@example.com npm run dev:api`, then use the link printed in that terminal.

## Setting it up

This is done once. Steps 1 to 3 need accounts that only you can sign in to.

**1. Email (Resend).** Sign up at resend.com (the free tier is 3,000 emails a month). Under
Domains, add `frankiesimms.com`. It lists a few DNS records (for DKIM and a `send` subdomain): add
each one in Namecheap (step 3) and wait for Resend to say the domain is verified. Then, under API
Keys, create a key with sending access. Resend sees the addresses Wishy emails, and the emails.

**2. The server (Fly.io).** With `flyctl` installed and signed in, from this folder:

```bash
fly apps create wishy-api        # if the name is taken, choose another and change `app` in fly.toml
fly volumes create wishy_data --size 1 --region ewr --app wishy-api
fly secrets set --app wishy-api ADMIN_EMAILS=you@example.com RESEND_API_KEY=re_...
fly deploy --ha=false
fly certs add wishy-api.frankiesimms.com --app wishy-api
```

`--ha=false` matters: the database is one file on one volume, so there must be one machine.
`https://wishy-api.fly.dev/health` should answer `ok`. One machine is always running, so the
hourly checks happen on time (a small monthly cost, plus about $0.15 a month for the volume). Fly snapshots the volume daily
and keeps 5 days.

For notifications on phones, make a key pair once and set it as secrets (they are not in the repo):

```bash
npx web-push generate-vapid-keys
fly secrets set --app wishy-api VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com
```

Without them the server says so at startup and the app doesn't offer notifications.

`fly logs` says what kind of email couldn't be sent ("price drop"), and never its subject, which could name a gift.

The server also copies the database once a day to `backups/` beside it on the volume (`server/src/backups.ts`),
keeping the newest 14 (`BACKUP_KEEP` changes that), or fewer when the volume is short of room: it always leaves 100 MB free, so copies can't stop the app from saving. Those cover a bad migration, a mistaken delete or a damaged
file, and `fly ssh sftp get /data/backups/wishy-YYYY-MM-DD.db` fetches one. They are on the same volume, so
they don't help if the volume itself is lost.

What's inside gifts to open in Wishy, and how to use the gift cards and vouchers people keep (codes, links, notes and photos), is encrypted with a key in `/data/codes.key`. The server
makes it the first time it starts, so there's nothing to set up. It isn't in the daily copies on purpose, so a copy that
gets out doesn't give anyone's codes away. A copy restored on the same volume works as it is. If you ever move the database to another
server or volume, bring that file too (`fly ssh sftp get /data/codes.key`), or nothing wrapped before then can be opened.

**3. DNS (Namecheap).** Domain List, `frankiesimms.com`, Manage, Advanced DNS. Add a CNAME record
with host `wishy-api` and value `wishy-api.fly.dev` (`fly certs show wishy-api.frankiesimms.com`
confirms what it wants), plus Resend's records from step 1. Namecheap adds `.frankiesimms.com` to
each host itself, so enter `send`, not `send.frankiesimms.com`.

**4. GitHub.** In this repo's Settings, Pages, set Source to **GitHub Actions**, then run the Web
workflow (or merge anything to `main`). For automatic server deploys, add an Actions secret named
`FLY_API_TOKEN` with the output of `fly tokens create deploy --app wishy-api`. Without it, deploy
with `fly deploy --ha=false` by hand.

**5.** Open [frankiesimms.com/wishy](https://frankiesimms.com/wishy/) and sign in with the address
in `ADMIN_EMAILS`.

Settings are in `fly.toml` (`[env]`): `WEB_URL`, `API_URL` (this server's own address, which the Claude connector names itself with), `APP_TZ` (the time zone a day starts in),
`MAIL_FROM`. Secrets: `ADMIN_EMAILS` (comma-separated), `RESEND_API_KEY`.
