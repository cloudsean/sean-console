import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, hours, money, percent, relative } from "../../src/lib/format.ts";

test("money keeps cents below a thousand and compacts above it", () => {
  assert.equal(money(0), "$0.00");
  assert.equal(money(1_248), "$12.48");
  assert.equal(money(100_000), "$1.0k");
});

test("hours reports minutes below one hour and never divides by zero", () => {
  assert.equal(hours(null), "no burn");
  assert.equal(hours(0.5), "30m");
  assert.equal(hours(26.25), "26.3h");
});

test("percent clamps to the bar range and survives a zero total", () => {
  assert.equal(percent(0, 0), 0);
  assert.equal(percent(50, 100), 50);
  assert.equal(percent(200, 100), 100);
  assert.equal(percent(-10, 100), 0);
});

test("relative buckets seconds, minutes and hours", () => {
  const now = Date.now();
  assert.equal(relative(new Date(now - 5_000).toISOString()), "5s ago");
  assert.equal(relative(new Date(now - 5 * 60_000).toISOString()), "5m ago");
  assert.equal(relative(new Date(now - 3 * 3_600_000).toISOString()), "3h ago");
  assert.equal(relative("not a date"), "unknown");
});

test("clock renders a timestamp and refuses garbage", () => {
  assert.equal(clock("2024-05-06T07:08:09.000Z"), "07:08:09");
  assert.equal(clock("nope"), "--:--:--");
});
