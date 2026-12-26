// From captures/event-list/GET-class-pass-types.shape.json: the tickets and punch cards a studio sells at YOGO, each
// with the class types it is valid for. A pass for one class at a price is a single ticket.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const pass = z.object({
  id: z.number(),
  name: z.string().nullish(),
  archived: z.union([z.boolean(), z.number()]).nullish(),
  pass_type: z.string() /* fixed_count, or a time-limited pass */,
  number_of_classes: z.number().nullish(),
  price: z.number().nullish(),
  latest_valid_until_date: z.string().nullish() /* 2026-08-31, the last day it can be used; null without one */,
  class_types: z.array(z.object({ id: z.number() })),
});

export default defineOperation({
  name: "GET /class-pass-types",
  effect: "read",
  rest: { method: "GET", path: "/class-pass-types", query: (v) => ({ client: v.client, "populate[]": ["class_types"] }) },
  variables: z.object({ client: z.string().regex(/^\d+$/) }),
  response: z.array(pass),
  needs: { client: { value: "1172" } },
});
