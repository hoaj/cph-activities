import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listUpcoming from "../operations/listUpcoming";
import { toSlots } from "../lib/slots";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

export default defineCommand({
  name: "availability list",
  summary:
    "The times a venue that books through Understory has from a day on (Folkehuset Absalon: company 9cb90a4674d340d1962b92603c06db31), each with its experience's id and name, the seats left and whether it is sold out; read from the public API its booking widget uses. Absalon's `event list` gives each event's experienceIds. Understory answers an unknown company as one with no times: no slots",
  args: z.object({
    company: z.string().regex(/^[0-9a-f]{32}$/, "a 32-character Understory company id").describe("the venue's Understory company id (Folkehuset Absalon: 9cb90a4674d340d1962b92603c06db31)"),
    experience: z.array(z.string().min(1)).optional().describe("only these experiences (ids, from Absalon's `event list` experienceIds); repeat for several"),
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    limit: z.coerce.number().int().min(1).max(1000).default(100).describe("most slots to return (default 100)"),
  }),
  uses: [listUpcoming],
  output: z.object({
    company: z.string().min(1),
    from: isoDate,
    to: isoDate,
    total: z.number().int().min(0),
    complete: z.boolean(),
    slots: z.array(
      z.object({
        experienceId: z.string().min(1),
        name: z.string(),
        date: isoDate,
        time: hhmm,
        endTime: hhmm.nullable(),
        seatsLeft: z.number().min(0),
        seats: z.number().min(0).nullable(),
        soldOut: z.boolean(),
        priceDKK: z.number().min(0).nullable(),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const from = args.from ?? today();
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const r = await call(listUpcoming, { id: args.company, from, to, ...(args.experience?.length ? { experienceIds: [...new Set(args.experience)].join(",") } : {}) });
    const slots = toSlots(r.items, from, to);
    return { company: args.company, from, to, total: slots.length, complete: slots.length <= args.limit, slots: slots.slice(0, args.limit) };
  },
});
