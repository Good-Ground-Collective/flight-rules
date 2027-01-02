import { z } from "zod";

const requestBase = "http://127.0.0.1";

/** What the browser came back with: a ticket, the person's refusal, or a failure at Atlassian. */
export type CallbackAnswer = { kind: "ticket"; ticket: string } | { kind: "declined" } | { kind: "failed" };

/**
 * The address a browser is sent back to, whole or as a request line has it, read into its state and
 * its answer. An error wins over a ticket, and an address with neither is no answer.
 */
export const CallbackAnswerSchema = z
  .string()
  .transform((address, context) => {
    if (!URL.canParse(address.trim(), requestBase)) {
      context.addIssue({ code: "custom", message: "not an address" });
      return z.NEVER;
    }

    const url = new URL(address.trim(), requestBase);
    return { ...Object.fromEntries(url.searchParams), path: url.pathname };
  })
  .pipe(
    z.object({
      path: z.literal("/callback"),
      state: z.string(),
      ticket: z.string().min(1).optional(),
      error: z.string().optional(),
    }),
  )
  .transform(({ state, ticket, error }, context): { state: string; answer: CallbackAnswer } => {
    if (error !== undefined) return { state, answer: { kind: error === "access_denied" ? "declined" : "failed" } };
    if (ticket !== undefined) return { state, answer: { kind: "ticket", ticket } };

    context.addIssue({ code: "custom", message: "neither a ticket nor an error" });
    return z.NEVER;
  });
