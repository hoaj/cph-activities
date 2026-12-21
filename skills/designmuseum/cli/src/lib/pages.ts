// What the calendar and an event's own page hold, the same on the Danish and the English ones.
import { z } from "zod";
import type { HtmlFields } from "../runtime/html";
import { slugOf } from "./events";

export const calendarFields = {
  events: {
    each: "div.event",
    in: ".events__events",
    fields: {
      href: { css: "a", attr: "href" },
      kind: { css: ":scope", attr: "data-type" } /* single, recurring or permanent */,
      days: { css: ":scope", attr: "data-day" } /* a JSON list: dates, or weekdays of a permanent one */,
      tags: { css: ":scope", attr: "data-tags" } /* a JSON list, or empty */,
      title: ".event__header",
      text: ".event__description",
      period: { css: ".event__dates time", attr: "datetime", all: true } /* the first and the last date */,
      time: ".event__weekday__time .time",
    },
  },
} satisfies HtmlFields;

const text = z.string().nullable();
export const calendarPage = z
  .object({ events: z.array(z.object({ href: text, kind: text, days: text, tags: text, title: text, text, period: z.array(z.string()), time: text })) })
  .superRefine((page, ctx) => {
    // An empty calendar is an empty list; entries none of which can be read are a changed layout.
    if (page.events.length > 0 && !page.events.some((e) => slugOf(e.href) && e.kind && e.title && e.time)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no event in the calendar has a link, a kind, a title and a time" });
    }
  });

export const eventFields = {
  heading: ".standard__intro__heading h1",
  subheading: ".standard__intro__heading .subheading",
  facts: { css: ".standard__intro__meta", lines: true } /* Sted, Dato og tid, Pris or Entré, each a line above its text */,
  text: { css: ".standard__intro__content", lines: true },
  themes: { css: ".standard__intro__content h3", all: true } /* 27. december: the theme of that day's tour */,
  links: { each: "a", in: ".standard__intro__meta", fields: { href: { css: ":scope", attr: "href" }, label: { css: ":scope" } } },
} satisfies HtmlFields;

export const eventPage = z.object({
  heading: z.string().min(1),
  subheading: text,
  facts: z.array(z.string()),
  text: z.array(z.string()).nullable(),
  themes: z.array(z.string()),
  links: z.array(z.object({ href: text, label: text })),
});

export const slug = z.string().regex(/^[a-z0-9%_-]+$/i);
