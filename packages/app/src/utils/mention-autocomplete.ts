/** The `@query` being typed: where it starts, where the cursor is, and the text after `@`. */
export interface MentionRange {
  start: number;
  end: number;
  query: string;
}

interface FindActiveMentionInput {
  text: string;
  cursorIndex: number;
}

interface ReplaceMentionInput {
  text: string;
  mention: MentionRange;
  replacement: string;
}

const INVALID_MENTION_QUERY_CHARS = /[\s\n\r\t"'<>]/;

/** The `@` mention the cursor is in, for files in the composer and people in doc comments. */
export function findActiveMention(input: FindActiveMentionInput): MentionRange | null {
  const clampedCursor = Math.max(0, Math.min(input.cursorIndex, input.text.length));
  const beforeCursor = input.text.slice(0, clampedCursor);

  for (
    let atIndex = beforeCursor.lastIndexOf("@");
    atIndex >= 0;
    atIndex = atIndex === 0 ? -1 : beforeCursor.lastIndexOf("@", atIndex - 1)
  ) {
    // Skip @ that looks like part of an email address (local-part char immediately before @).
    if (atIndex > 0 && /[\w+]/.test(beforeCursor[atIndex - 1]!)) {
      continue;
    }

    const query = beforeCursor.slice(atIndex + 1);
    if (INVALID_MENTION_QUERY_CHARS.test(query)) {
      continue;
    }
    return {
      start: atIndex,
      end: clampedCursor,
      query,
    };
  }

  return null;
}

export function formatQuotedFileMentionPath(relativePath: string): string {
  const safePath = relativePath.replace(/"/g, '\\"');
  return `"${safePath}"`;
}

/** The text with the mention, `@` included, replaced. */
export function replaceMention(input: ReplaceMentionInput): string {
  const before = input.text.slice(0, input.mention.start);
  const after = input.text.slice(input.mention.end);
  return `${before}${input.replacement}${after}`;
}
