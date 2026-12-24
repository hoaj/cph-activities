// AWS WAF's captcha on billetto.dk's front page is a block, not a bug in bootstrap (#348).
import { expect, test } from "bun:test";
import { refuseCaptcha } from "../src/lib/captcha";
import { Failure } from "../src/runtime/envelope";

test("a front page that asks for a captcha is blocked \"captcha\"", () => {
  let thrown: unknown;
  try {
    refuseCaptcha({ "x-amzn-waf-action": "captcha" });
  } catch (e) {
    thrown = e;
  }
  expect(thrown).toBeInstanceOf(Failure);
  expect(thrown).toMatchObject({ kind: "network", details: { blocked: "captcha" } });
});

test("any other front page goes on", () => {
  expect(() => refuseCaptcha({})).not.toThrow();
  expect(() => refuseCaptcha(undefined)).not.toThrow();
  // a silent challenge solves itself in a browser
  expect(() => refuseCaptcha({ "x-amzn-waf-action": "challenge" })).not.toThrow();
});
