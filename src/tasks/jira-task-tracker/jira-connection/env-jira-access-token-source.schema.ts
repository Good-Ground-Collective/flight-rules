import { z } from "zod";

export const EnvJiraAccessTokenSourcePropsSchema = z.object({
  token: z.string().min(1),
});

export type EnvJiraAccessTokenSourceProps = z.input<typeof EnvJiraAccessTokenSourcePropsSchema>;
