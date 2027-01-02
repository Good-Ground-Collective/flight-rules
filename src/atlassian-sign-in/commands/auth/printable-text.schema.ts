import { z } from "zod";

/** Text from Atlassian made safe to print: nothing in it can move the cursor, add a line or reorder the rest. */
export const PrintableTextSchema = z
  .string()
  .transform((text) => text.replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu, ""));
