import { expect, test } from "vitest";
import { errorText } from "./api";
import { ago, count, dayName, distance, safeNext } from "./format";

test("relative times", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const at = (m) => ago(new Date(now - m * 60000).toISOString(), now);
  expect([at(0), at(5), at(120), at(60 * 30), at(60 * 72)]).toEqual(["just now", "5 min ago", "2 hr ago", "yesterday", "3 days ago"]);
});
test("plurals", () => expect([count(1, "item"), count(0, "item")]).toEqual(["1 item", "0 items"]));
test("sign-in never sends people to another site", () => {
  expect(safeNext("/item/1")).toBe("/item/1");
  for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", null]) expect(safeNext(bad)).toBe("/");
});
test("server errors become plain sentences", () => {
  expect(errorText(422, { detail: [{ msg: "Value error, Write a message first." }] })).toBe("Write a message first.");
  expect(errorText(500, null)).toMatch(/went wrong/);
});
test("distance falls back to the city", () => {
  expect([distance({ km: 1 }), distance({ km: 7 }), distance({ area: "Taguig, Philippines" })]).toEqual(["Within 1 km", "7 km away", "Taguig"]);
});
test("chat days", () => {
  const now = new Date(2026, 11, 25, 0, 10);
  expect([dayName(new Date(2026, 11, 25, 0, 1), now), dayName(new Date(2026, 11, 24, 23, 59), now)]).toEqual(["Today", "Yesterday"]);
});
