// A person's pronouns, for the words Wishy writes about them ("Mom added 4 things to her list"). Everyone starts as "they" until
// they, or the person who looks after their list, picks another. No dependencies: the server and the app both import this.

export const PRONOUNS = ["they", "she", "he"] as const;
export type Pronouns = (typeof PRONOUNS)[number];

export const PRONOUN_LABELS: Record<Pronouns, string> = { they: "they/them", she: "she/her", he: "he/him" };

/** The forms the emails use, for each choice. */
export const PRONOUN_WORDS: Record<Pronouns, { subject: string; possessive: string }> = {
  they: { subject: "they", possessive: "their" },
  she: { subject: "she", possessive: "her" },
  he: { subject: "he", possessive: "his" },
};

export const asPronouns = (v: unknown): Pronouns => (PRONOUNS as readonly unknown[]).includes(v) ? (v as Pronouns) : "they";
