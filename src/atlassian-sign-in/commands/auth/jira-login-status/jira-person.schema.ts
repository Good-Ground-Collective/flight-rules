import { z } from "zod";
import { PrintableTextSchema } from "../printable-text.schema.js";

/** Jira's `myself`, as the one line that names the person. */
export const JiraPersonSchema = z
  .object({ displayName: PrintableTextSchema, emailAddress: PrintableTextSchema.optional() })
  .transform(({ displayName, emailAddress }) => (emailAddress ? `${displayName} <${emailAddress}>` : displayName));
