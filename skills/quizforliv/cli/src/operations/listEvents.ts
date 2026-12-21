// From captures/event-list/GET-pubquizzer.shape.json: the page itself, server-rendered by WordPress, carries every
// upcoming pub quiz in all towns, a section per month and a card per quiz. The town filter (?by=) is not used: the whole
// list is one request too, and shows whether the page still holds quizzes at all.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const card = z.object({
  title: z.string().nullable(),
  badge: z.string().nullable() /* FODBOLD, SPORT, ALMEN VIDEN, ANDRE */,
  meta: z.array(z.string()) /* Mandag 28. december; 19.00–21.00; <bar> – <town>; Maks. 4 pr. hold; 200 kr. pr. holdbillet */,
  action: z.string().nullable() /* Køb billet, or how to sign up by e-mail */,
  link: z.string().nullable() /* the ticket page; none when the team signs up by e-mail */,
  facebook: z.string().nullable(),
});

export default defineOperation({
  name: "GET /pubquizzer/",
  effect: "read",
  rest: { method: "GET", path: "/pubquizzer/" },
  html: {
    fields: {
      months: {
        each: ".qfl-live-quizzes-month",
        in: ".qfl-live-quizzes-page",
        fields: {
          heading: ".qfl-live-quizzes-month__heading",
          cards: {
            each: "article",
            in: ".qfl-live-quizzes",
            fields: {
              title: ".qfl-quiz-card__title",
              badge: ".qfl-quiz-card__badge",
              meta: { css: ".qfl-quiz-card__meta-item > span:not(.qfl-quiz-card__icon)", all: true },
              action: ".qfl-quiz-card__cta",
              link: { css: "a.qfl-quiz-card__hit", attr: "href" },
              facebook: { css: "a.qfl-quiz-card__facebook", attr: "href" },
            },
          },
        },
      },
      // every quiz on the page, in a month or not
      quizzes: { css: ".qfl-live-quizzes-page article", attr: "class", all: true },
    },
  },
  variables: z.object({}),
  response: z.object({ months: z.array(z.object({ heading: z.string().nullable(), cards: z.array(card) })), quizzes: z.array(z.string()) }).superRefine((page, ctx) => {
    // No quizzes is an empty list; quizzes none of which can be read are a changed layout.
    if (page.quizzes.length > 0 && !page.months.some((m) => m.cards.some((c) => toRow(c, m.heading) !== null))) {
      ctx.addIssue({ code: "custom", path: ["months"], message: "no quiz on the page has a title, a day, a clock and a place" });
    }
  }),
});
