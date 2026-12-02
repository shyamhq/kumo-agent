import { describe, expect, it } from "vitest";
import { matchPeople, splitMentions } from "./person-mentions";

const people = [
  { id: "a", name: "Ana" },
  { id: "b", name: "Ana Lee" },
  { id: "c", name: "GShyam Meher" },
];

describe("person mentions", () => {
  it("matches any word of a name", () => {
    expect(matchPeople(people, "meh").map((p) => p.id)).toEqual(["c"]);
    expect(matchPeople(people, "ana").map((p) => p.id)).toEqual(["a", "b"]);
    expect(matchPeople(people, "")).toHaveLength(3);
  });

  it("draws known names as mentions, the longest that fits", () => {
    expect(splitMentions("@Ana Lee and @Ana, not @Bob", people)).toEqual([
      { start: 0, text: "@Ana Lee", mention: true },
      { start: 8, text: " and ", mention: false },
      { start: 13, text: "@Ana", mention: true },
      { start: 17, text: ", not @Bob", mention: false },
    ]);
  });
});
