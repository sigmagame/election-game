/** Phase 7 rules: 80% satisfaction and the remaining-posts limits. Run: npx tsx scripts/test-negotiation-rules.ts */
import assert from "node:assert/strict";
import { postShortage, postsLeft, promisedPosts, satisfiedAt } from "@/engine/lok-sabha-negotiation-engine";

assert.equal(satisfiedAt(10), 8);
assert.equal(satisfiedAt(11), 9, "rounds up");
assert.equal(satisfiedAt(1), 1);

const deal = (terms: string, status = "ACCEPTED", arrangement = "JOIN") => ({ status, arrangement, terms });

// State: 34 Ministers (one stays with the CM party) and 7 Deputy Ministers.
const none = postsLeft([], "ASSEMBLY");
assert.equal(none.big, 34);
assert.equal(none.small, 7);
const state = [deal("3 Ministers; 3 Deputy Ministers"), deal("10 Ministers; 2 Deputy Ministers")];
const left = postsLeft(state, "ASSEMBLY");
assert.equal(left.big, 21);
assert.equal(left.small, 2);
assert.equal(postShortage({ key: 0, big: 21, small: 2, independent: 0, regular: 0 }, state, "ASSEMBLY"), null);
assert.ok(postShortage({ key: 0, big: 22, small: 0, independent: 0, regular: 0 }, state, "ASSEMBLY"));
assert.ok(postShortage({ key: 0, big: 0, small: 3, independent: 0, regular: 0 }, state, "ASSEMBLY"));

// Deals that are not agreed joins do not use up posts.
const pending = [deal("30 Ministers; 7 Deputy Ministers", "PENDING"), deal("30 Ministers", "ACCEPTED", "OUTSIDE_SUPPORT")];
assert.equal(postsLeft(pending, "ASSEMBLY").big, 34);

assert.ok(promisedPosts("3 Ministers; 3 Deputy Ministers"));
console.log("ok - 80% satisfaction and remaining-post limits");
