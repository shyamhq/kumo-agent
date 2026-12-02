import { chmod, mkdir, writeFile } from "node:fs/promises";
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
  // Someone else who has opened a doc here, so `@` has a person to offer besides the viewer.
  await writeFile(path.join(path.dirname(docPath()), "people.json"), '{"user_ana":"Ana Lee"}');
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

    // Selecting text opens a comment box right there; the comment highlights what it quotes.
    const line = doc.getByText("Ship it behind the gate first.");
    await line.click({ clickCount: 3 });
    const popover = doc.getByTestId("doc-popover");
    await popover
      .getByRole("textbox", { name: "Comment on the selected text" })
      .fill("Which gate?");
    await popover.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(popover).toHaveCount(0);
    const rail = doc.getByTestId("doc-rail");
    await expect(rail.getByTestId("doc-thread")).toContainText("Which gate?");

    const thread = rail.getByTestId("doc-thread");
    await thread.getByRole("button", { name: "Reply", exact: true }).click();
    // `@` offers the other people who have opened docs here; your own comments read "You".
    const replyBox = thread.getByRole("textbox", { name: "Reply" });
    await replyBox.pressSequentially("Staging first. @an");
    await page.keyboard.press("Enter");
    await expect(replyBox).toHaveValue("Staging first. @Ana Lee ");
    await thread.getByRole("button", { name: "Reply", exact: true }).last().click();
    await expect(thread).toContainText("Staging first. @Ana Lee");
    await expect(thread).toContainText("You ·");
    await expect(thread).not.toContainText("Owner");

    // A thread whose last word is a person's waits on the agent: the doc offers to send it. This
    // doc's agent is gone, so the send says so and how to reach another agent.
    const sendToAgent = doc.getByTestId("doc-send-to-agent");
    await sendToAgent.getByRole("button", { name: "Send to agent (1)" }).click();
    await expect(sendToAgent).toContainText("was deleted");

    // Resolving folds the thread under "Resolved", where it can be reopened.
    await thread.getByRole("button", { name: "Resolve", exact: true }).click();
    await expect(rail.getByTestId("doc-thread")).toHaveCount(0);
    await expect(sendToAgent).toHaveCount(0);
    await rail.getByRole("button", { name: "Resolved (1)", exact: true }).click();
    await expect(thread.getByRole("button", { name: "Reopen", exact: true })).toBeVisible();

    await page.goto(`/docs/${DOC_ID}`);
    const linkedRail = page.getByTestId("doc-rail");
    await linkedRail.getByRole("button", { name: "Resolved (1)", exact: true }).click();
    const linked = linkedRail.getByTestId("doc-thread");
    await expect(linked).toContainText("Which gate?");
    await expect(linked).toContainText("Staging first.");

    // Delete sits in the comment's menu and asks first; the thread's replies go with it.
    page.once("dialog", (dialog) => void dialog.accept());
    await linked.getByLabel("Comment actions").first().click();
    await page.getByText("Delete", { exact: true }).click();
    await expect(page.getByTestId("doc-thread")).toHaveCount(0);

    // A comment the daemon can't save keeps its text and says why, where it was written. The doc
    // stays readable, so the 5 s refresh keeps the rail on screen.
    await chmod(path.dirname(docPath()), 0o555);
    const box = linkedRail.getByRole("textbox", { name: "Comment on the doc" });
    await box.fill("Lost?");
    await linkedRail.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(linkedRail).toContainText("EACCES");
    await expect(box).toHaveValue("Lost?");
  } finally {
    await chmod(path.dirname(docPath()), 0o755).catch(() => undefined);
    await session.cleanup();
  }
});
