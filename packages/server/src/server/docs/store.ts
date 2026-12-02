import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pLimit from "p-limit";
import { z } from "zod";
import type { MessageAuthor } from "@getpaseo/protocol/agent-types";
import {
  DOC_ID_PATTERN,
  DocSchema,
  type Doc,
  type DocComment,
  type DocCommentOp,
  type DocPerson,
} from "@getpaseo/protocol/docs/types";
import { writeJsonFileAtomic } from "../atomic-file.js";
import { readKumoComputer } from "../kumo-computer.js";

export interface PublishInput {
  title: string;
  markdown: string;
  docId?: string;
  agentId: string;
  workspaceId: string | null;
}

const PeopleSchema = z.record(z.string(), z.string());

// Every DocStore in the daemon shares this queue, so each read-change-write of a doc file runs alone.
// ponytail: one queue for all docs; per-doc queues if writes ever pile up.
const write = pLimit(1);

/** Docs agents publish for people to read and comment on: `$PASEO_HOME/docs/<id>.json`. */
export class DocStore {
  private readonly dir: string;

  constructor(paseoHome: string) {
    this.dir = join(paseoHome, "docs");
  }

  publish(input: PublishInput): Promise<Doc> {
    return write(async () => {
      const previous = input.docId === undefined ? null : await this.read(input.docId);
      if (input.docId !== undefined && !previous) throw new Error(`No doc ${input.docId}`);
      const doc: Doc = {
        id: previous?.id ?? randomBytes(6).toString("base64url"),
        title: input.title,
        version: (previous?.version ?? 0) + 1,
        agentId: input.agentId,
        workspaceId: input.workspaceId,
        updatedAt: new Date().toISOString(),
        markdown: input.markdown,
        comments: previous?.comments ?? [],
      };
      await this.save(doc);
      return doc;
    });
  }

  async read(docId: string): Promise<Doc | null> {
    let text: string;
    try {
      text = await readFile(this.path(docId), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    return DocSchema.parse(JSON.parse(text));
  }

  comment(docId: string, op: DocCommentOp, author: MessageAuthor): Promise<Doc> {
    return write(async () => {
      const doc = await this.read(docId);
      if (!doc) throw new Error(`No doc ${docId}`);
      const next = { ...doc, comments: applyCommentOp(doc.comments, op, author) };
      await this.save(next);
      return next;
    });
  }

  /** Everyone who opened a doc here (`people.json`, id → latest name), noting `person` first. */
  meet(person: DocPerson | undefined): Promise<DocPerson[]> {
    return write(async () => {
      const people = await this.people();
      if (person && people[person.id] !== person.name) {
        people[person.id] = person.name;
        await writeJsonFileAtomic(this.peoplePath(), people);
      }
      return Object.entries(people).map(([id, name]) => ({ id, name }));
    });
  }

  // A file it can't read as people (hand-edited, torn) starts the list again rather than
  // failing every docs response.
  private async people(): Promise<Record<string, string>> {
    let text: string;
    try {
      text = await readFile(this.peoplePath(), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw error;
    }
    try {
      return PeopleSchema.parse(JSON.parse(text));
    } catch {
      return {};
    }
  }

  // Not a doc path: doc ids are 8 characters (`DOC_ID_PATTERN`).
  private peoplePath(): string {
    return join(this.dir, "people.json");
  }

  private save(doc: Doc): Promise<void> {
    return writeJsonFileAtomic(this.path(doc.id), doc);
  }

  private path(docId: string): string {
    // The id reaches this from agents and clients: never let it name another path.
    if (!DOC_ID_PATTERN.test(docId)) throw new Error(`Not a doc id: ${docId}`);
    return join(this.dir, `${docId}.json`);
  }
}

/** The rules for comments, in one place: replies one level deep, only roots resolve, only the
 *  author deletes, and deleting a root deletes its replies. Throws on a broken rule. */
export function applyCommentOp(
  comments: readonly DocComment[],
  op: DocCommentOp,
  author: MessageAuthor,
): DocComment[] {
  const now = new Date().toISOString();
  if (op.kind === "add") {
    if (op.parentId !== null && !isRoot(comments, op.parentId)) {
      throw new Error("A reply needs a root comment to reply to");
    }
    const comment: DocComment = {
      id: randomBytes(6).toString("base64url"),
      parentId: op.parentId,
      author: { id: author.id, name: author.name },
      body: op.body,
      quote: op.parentId === null ? op.quote : null,
      createdAt: now,
      resolvedAt: null,
    };
    return [...comments, comment];
  }
  if (op.kind === "resolve") {
    if (!isRoot(comments, op.commentId)) throw new Error("No such thread to resolve");
    return comments.map((c) =>
      c.id === op.commentId ? { ...c, resolvedAt: op.resolved ? now : null } : c,
    );
  }
  const target = comments.find((c) => c.id === op.commentId);
  if (!target) throw new Error("No such comment");
  if (target.author.id !== author.id) throw new Error("Only its author can delete a comment");
  return comments.filter((c) => c.id !== op.commentId && c.parentId !== op.commentId);
}

function isRoot(comments: readonly DocComment[], id: string): boolean {
  return comments.some((c) => c.id === id && c.parentId === null);
}

/** Where people open a doc: the daemon's own Kumo address, or null off Kumo (no address to share). */
export function docUrl(docId: string, publicUrl = process.env.PUBLIC_URL): string | null {
  if (!publicUrl || !readKumoComputer(publicUrl)) return null;
  return new URL(`/docs/${docId}`, publicUrl).href;
}
