import { describe, expect, it } from "vitest";
import { sameWords } from "@/lib/studio/openings";
import { postsIn } from "@/lib/studio/planner";
describe("sameWords", () => {
  it("spots a reworded post and lets a new thought through", () => {
    expect(sameWords("Can’t find a trusted moving company in Lagos?", "Can't find a trusted moving company in Lagos? Your search ends here!")).toBe(true);
    expect(sameWords("The generator key is always in the last carton you open.", "Can't find a trusted moving company in Lagos?")).toBe(false);
  });
});
describe("postsIn", () => {
  it("reads a clean or fenced answer", () => {
    expect(postsIn('```json\n{"posts":[{"n":1,"hook":"a"}]}\n```')).toHaveLength(1);
  });
  it("keeps the good posts when one is broken or cut off", () => {
    expect(postsIn('{"posts":[{"n":1,"hook":"a } \\" b"},{"n":2,"hook":bad},{"n":3,"hook":"c"},{"n":4,"ho').map((p) => p.n)).toEqual([1, 3]);
  });
  it("gives nothing for nonsense", () => expect(postsIn("sorry")).toEqual([]));
});
