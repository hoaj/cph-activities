// From captures/event-list/GET-root.shape.json: the storefront's front page links to the page of every gus type
// (Understory's "experiences") Sauna Svala sells, with or without dates. The page's own data names them too, but as a
// turbo-stream with values sent later; the links are plain.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { idOf } from "../lib/events";

export default defineOperation({
  name: "GET /",
  effect: "read",
  rest: { method: "GET", path: "/" },
  html: { fields: { links: { css: 'a[href*="/experience/"]', attr: "href", all: true } } },
  variables: z.object({}),
  // a front page with no gus type on it, or a link with no id, is a changed page
  response: z.object({ links: z.array(z.string().refine((l) => idOf(l) !== undefined, "no gus type's id in the link")).min(1) }),
});
