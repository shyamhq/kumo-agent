import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "../support/fixtures";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";

const DOC_ID = "E2eDoc01";

function docPath() {
  const home = process.env.E2E_PASEO_HOME;
  if (!home) throw new Error("Missing isolated E2E home");
  return path.join(home, "docs", `${DOC_ID}.json`);
}

async function seedDoc() {
  await mkdir(path.dirname(docPath()), { recursive: true });
  await writeFile(
    docPath(),
    JSON.stringify({
      id: DOC_ID,
      title: "Rollout plan",
      version: 1,
      agentId: "agent-seed",
      workspaceId: null,
      updatedAt: new Date().toISOString(),
      markdown:
        "# Rollout plan\n\nShip it behind the gate first.\n\n```mermaid\nflowchart LR\n  A --> B\n```\n",
      comments: [],
    }),
  );
}

test("a published doc opens beside the chat, takes a comment, and keeps it at its link", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await seedDoc();
  const session = await seedMockAgentWorkspace({
    repoPrefix: "doc-view-",
    title: "Doc view e2e",
    initialPrompt: `emit synthetic published doc ${DOC_ID}`,
  });

  try {
    await openAgentRoute(page, session);
    const card = page.getByTestId("doc-card");
    await expect(card).toContainText("Synthetic doc", { timeout: 120_000 });
    await card.getByRole("button", { name: "Open", exact: true }).click();

    const doc = page.getByTestId("doc-view");
    await expect(doc.getByRole("heading", { name: "Rollout plan" })).toBeVisible();
    await expect(doc.getByRole("img", { name: "Diagram" })).toBeVisible();

    await doc.getByRole("textbox", { name: "Comment on the doc" }).fill("Which gate?");
    await doc.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(doc.getByTestId("doc-thread")).toContainText("Which gate?");
    await expect(doc.getByRole("textbox", { name: "Comment on the doc" })).toHaveValue("");

    const thread = doc.getByTestId("doc-thread");
    await thread.getByRole("button", { name: "Reply", exact: true }).click();
    await thread.getByRole("textbox", { name: "Reply" }).fill("Staging first.");
    await thread.getByRole("button", { name: "Reply", exact: true }).last().click();
    await expect(thread).toContainText("Staging first.");
    await thread.getByRole("button", { name: "Resolve", exact: true }).click();
    await expect(thread.getByRole("button", { name: "Reopen", exact: true })).toBeVisible();

    await page.goto(`/docs/${DOC_ID}`);
    const linked = page.getByTestId("doc-thread");
    await expect(linked).toContainText("Which gate?");
    await expect(linked).toContainText("Staging first.");

    // Deleting asks first, and the thread's replies go with it.
    page.once("dialog", (dialog) => void dialog.accept());
    await linked.getByRole("button", { name: "Delete", exact: true }).first().click();
    await expect(page.getByTestId("doc-thread")).toHaveCount(0);

    // A comment the daemon refuses keeps its text and says why, where it was written.
    await rm(docPath());
    const box = page.getByRole("textbox", { name: "Comment on the doc" });
    await box.fill("Lost?");
    await page.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(page.getByTestId("doc-comments")).toContainText(`No doc ${DOC_ID}`);
    await expect(box).toHaveValue("Lost?");
  } finally {
    await session.cleanup();
  }
});
