/**
 * Skills: step-by-step guides for Wishy's two longer routines, served as `skill://wishy/<name>/SKILL.md`
 * resources and by `get_wishy_skill`, for a client that doesn't list a server's skills. The one-line rules
 * stay in INSTRUCTIONS (mcp.ts); a guide holds the order of the calls and what never to do.
 *
 * Plain data, so `skills.test.ts` can check every tool a guide names is one the server registers.
 */

export interface SkillDef {
  name: string;
  /** What the client reads to decide when to use it. */
  description: string;
  body: string;
}

export const SKILLS: SkillDef[] = [
  {
    name: "gift-shopping",
    description:
      "Help the person choose, record and track gifts for other people. Use when they ask what to get someone, say they are getting or bought something, or ask what is left to buy.",
    body: `# Gift shopping

The surprise rule comes first. Nobody sees who is getting what on their own list until the day after the occasion each gift is for. The results already leave it out. Never guess or hint at it, and never use other tools to work it out.

1. Call get_home for the person's lists and the lists shared with them, then get_shopping for what they are already getting, their budgets and who owes whom.
2. To pick a gift for someone, call get_list for their list. Read what is still available, the prices, and the owner's sizes and likes (set_sizes_and_likes holds the "please don't get" line: respect it). list_people has the same for everyone you know.
3. Put the options to the person as a short list with prices in dollars (results give cents). Let them choose.
4. Record only what they say:
   - an item from the list: get_gift, with occasion when they say what it's for (get_list's occasions; left out, the next one). "date" with on picks the day the person finds out;
   - something not on the list: add_gift_not_on_list (how: online, store or made; only_me to keep it between them and anyone splitting it);
   - a gift for more than one person: also_list_ids, one list per person;
   - a gift split with other givers: with_user_ids from list_people;
   - splitting a gift someone else is already giving: join_gift, once they've agreed it with that person.
5. Move a gift along with update_gift: status getting or bought, its stage (ordered, arrived, wrapped), what they paid, and a tracking number. On a split gift, put_in is what they paid toward it themselves. Never mark one bought or wrapped unless they said so.
6. To keep an idea for themselves, save_idea_for_me. To share one with the other givers, suggest_idea (the owner never sees it). Turn a saved idea into a gift with get_saved_idea.
7. To tell the other givers something, add_comment. The list's owner never sees comments. delete_comment takes back one the person wrote.
8. When they say they are done buying for someone, ask first, then set_buying with done: true and mark_bought for the gifts that are not yet bought.
9. set_budget keeps what they plan to spend on someone, which only they see. When they say a split gift was paid back, tell them the amount and who owed it (get_shopping's owed), then settle_up. It can't be undone.

Never:
- say who is getting what on the person's own list, or work it out;
- drop_gift or remove a claim without being asked;
- put a price, link or note in that the person didn't give you. fill_in_from_link can fail (Amazon refuses): then ask them.
`,
  },
  {
    name: "my-wishlist",
    description:
      "Add to or change the person's own wishlist, or a list they look after. Use when they say what they want, ask to add something to their list, or want to change or remove an item.",
    body: `# My wishlist

1. Call get_home for the list ids, then get_list for the list as it stands, so you don't add something already on it.
2. Add with add_items. Items go at the top in the order given, all or none. Give only what the person said: a title, a price in dollars (29.99), links, notes (size, color, where to buy), a category, and how much they want it (really, like or idea). Never guess a size or a price.
3. If they want to think about it first, set draft: true. Only they see a draft until they put it on the list.
4. To fill in a store link's name, price and picture, use fill_in_from_link. Some stores refuse; then ask them.
5. To record sizes, likes and what not to get, use set_sizes_and_likes. Only the fields you pass change, and "" clears one. Everyone who can see their lists sees it.
6. Before update_item or remove_item on an item someone is getting: check with the person first. Everyone getting it is emailed that it changed or came off the list. Say that, and wait for their yes.
7. On their own list, the results show nothing about gifts still to come. Don't suggest otherwise.

Never remove or change an item the person didn't ask you to.
`,
  },
];

export const SKILLS_BY_NAME = new Map(SKILLS.map((s) => [s.name, s]));

export const skillUri = (name: string) => `skill://wishy/${name}/SKILL.md`;

/** The skill as a SKILL.md: the front matter a client reads to decide when to use it, then the steps. */
export const skillDocument = (skill: SkillDef) => `---\nname: ${skill.name}\ndescription: ${skill.description}\n---\n\n${skill.body.trim()}\n`;

/** One line per skill, for the tool's list and its answer to an unknown name. */
export const skillCatalog = () => SKILLS.map((s) => `- ${s.name}: ${s.description}`).join("\n");
