// billetto.dk is behind AWS WAF, which answers some browsers (GitHub's runners' among them) with a captcha instead of the
// front page (#348). That is a block, not a bug here: it is reported as one, and never solved.
import { Failure } from "../runtime/envelope";

/** Throws when the front page's response headers say AWS WAF asked for a captcha. */
export function refuseCaptcha(headers: Record<string, string> | undefined): void {
  if (headers?.["x-amzn-waf-action"] !== "captcha") return;
  throw new Failure("network", "billetto.dk asked the browser to solve a captcha (AWS WAF) instead of showing its front page.", { blocked: "captcha" });
}
