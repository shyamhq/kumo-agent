import { describe, expect, it } from "vitest";
import type { StreamItem } from "@/types/stream";
import { readDeliverable } from "./deliverable";

const at = new Date("2026-01-01T00:00:00.000Z");
const text = (body: string): StreamItem => ({
  kind: "assistant_message",
  id: "a",
  text: body,
  timestamp: at,
});

describe("readDeliverable", () => {
  it("reads an assistant message holding only provider images as an image", () => {
    expect(readDeliverable(text("\n\n![Image](/home/dev/.paseo/x.png)\n\n"))).toEqual({
      kind: "image",
    });
    // Escaped `]`, `)` and `\` as the server writes them, and two images merged into one row.
    expect(
      readDeliverable(text("![a \\] b](/tmp/a\\)b.png)\n\n![Image](https://x.test/b.png)")),
    ).toEqual({
      kind: "image",
    });
  });

  it("is null for prose, prose around an image, and the omitted-image notice", () => {
    expect(readDeliverable(text("Done."))).toBeNull();
    expect(readDeliverable(text("Here it is: ![Image](/tmp/a.png)"))).toBeNull();
    expect(
      readDeliverable(
        text("Image output was omitted because it was not available as a file path or URL."),
      ),
    ).toBeNull();
  });
});
