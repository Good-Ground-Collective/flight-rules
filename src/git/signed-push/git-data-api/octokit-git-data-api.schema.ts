import { z } from "zod";

export const OctokitGitDataApiPropsSchema = z.object({
  token: z.string().min(1).describe("Installation token; never appears in an error message"),
  owner: z.string().min(1),
  repo: z.string().min(1),
});

export type OctokitGitDataApiProps = z.input<typeof OctokitGitDataApiPropsSchema>;
