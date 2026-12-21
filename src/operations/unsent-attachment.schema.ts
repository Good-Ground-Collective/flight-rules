import { z } from "zod";

export const UnsentAttachmentSchema = z.strictObject({
  attachment: z.string().describe("The attachment spec, formatted as path#caption, that did not reach the pull request."),
  reason: z.string().describe("Why the attachment could not be sent."),
});
