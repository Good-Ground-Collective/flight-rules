import { z } from "zod";

export const FileJiraAccessTokenSourcePropsSchema = z.object({
  tokenFile: z.string().min(1),
});

export type FileJiraAccessTokenSourceProps = z.input<typeof FileJiraAccessTokenSourcePropsSchema>;
