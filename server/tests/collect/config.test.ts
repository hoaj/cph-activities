import { expect, test } from "bun:test";
import { counterFromEnv } from "../../src/collect/config";
import { SOURCES } from "../../src/collect/types";

test("default caps: kultunaut 150, visitorservice 60, every other source 30", () => {
  const c = counterFromEnv({});
  expect(c.cap("kultunaut")).toBe(150);
  expect(c.cap("visitorservice")).toBe(60);
  for (const s of SOURCES.filter((s) => s !== "kultunaut" && s !== "visitorservice")) expect(c.cap(s)).toBe(30);
});

test("SOURCE_CAP_PER_HOUR and per-source overrides", () => {
  const c = counterFromEnv({ SOURCE_CAP_PER_HOUR: "12", SOURCE_CAP_PER_HOUR_BILLETTO: "5" });
  expect(c.cap("absalon")).toBe(12); // the default for sources without their own entry
  expect(c.cap("kultunaut")).toBe(150);
  expect(c.cap("billetto")).toBe(5);
  expect(counterFromEnv({ SOURCE_CAP_PER_HOUR_KULTUNAUT: "400" }).cap("kultunaut")).toBe(400);
});

test("a bad number stops the server at start", () => {
  expect(() => counterFromEnv({ SOURCE_CAP_PER_HOUR: "lots" })).toThrow("SOURCE_CAP_PER_HOUR");
});
