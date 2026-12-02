/** Someone a text can mention: an id, and the display name the mention is written with. */
export interface MentionPerson {
  id: string;
  name: string;
}

/**
 * A person mention is plain text, `@` and the person's name, so it reads the same anywhere the
 * text goes. Text draws a name as a mention when it belongs to someone the caller knows.
 * ponytail: names, not ids; a renamed person's old mentions draw as plain text, and two people
 * with one name are one mention. Carry ids with the text once a mention has to notify someone.
 */

/** People whose name, or any word of it, starts with the query. */
export function matchPeople(people: readonly MentionPerson[], query: string): MentionPerson[] {
  const q = query.toLowerCase();
  return people.filter((p) =>
    p.name
      .toLowerCase()
      .split(/\s+/)
      .some((word) => word.startsWith(q)),
  );
}

/** How a person is written into text. */
export function personMention(person: MentionPerson): string {
  return `@${person.name}`;
}

export interface TextPart {
  /** Where the part starts in the text: a stable key. */
  start: number;
  text: string;
  mention: boolean;
}

/** The text cut into plain runs and mentions of the given people. */
export function splitMentions(text: string, people: readonly MentionPerson[]): TextPart[] {
  // Longest first, so "@Ana Lee" wins over "@Ana".
  const names = [...new Set(people.map((p) => p.name))].sort((a, b) => b.length - a.length);
  if (names.length === 0) return [{ start: 0, text, mention: false }];
  const pattern = new RegExp(`@(?:${names.map(escapeRegExp).join("|")})`, "g");
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) {
      parts.push({ start: last, text: text.slice(last, match.index), mention: false });
    }
    parts.push({ start: match.index, text: match[0], mention: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ start: last, text: text.slice(last), mention: false });
  return parts;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
