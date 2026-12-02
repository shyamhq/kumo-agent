/**
 * Tells an agent to put what people read in full into a doc (publish_doc), appended to its
 * system prompt on every open. Without it an agent asked for a plan writes a Markdown file or
 * pastes it into the chat, and people never see docs. How to answer comments lives in the doc
 * tools' own descriptions.
 */
export const DOC_INSTRUCTIONS = `<docs>
When you write something meant to be read in full (a plan, report, design or review), publish it with publish_doc instead of writing a Markdown file or pasting it into the chat. When the user, the project's instructions or your current mode ask for a file, write the file, and publish it as a doc as well so people can read and comment on it. To revise a doc, publish again with the same docId. People comment on it; when asked to check comments, use read_doc and answer with reply_doc_comment.
</docs>`;
