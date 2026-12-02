import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "../support/fixtures";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";

const DOC_ID = "E2eDoc01";

async function seedDoc() {
  const home = process.env.E2E_PASEO_HOME;
  if (!home) throw new Error("Missing isolated E2E home");
  await mkdir(path.join(home, "docs"), { recursive: true });
  await writeFile(
    path.join(home, "docs", `${DOC_ID}.json`),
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

    await page.goto(`/docs/${DOC_ID}`);
    await expect(page.getByTestId("doc-thread")).toContainText("Which gate?");
  } finally {
    await session.cleanup();
  }
});
