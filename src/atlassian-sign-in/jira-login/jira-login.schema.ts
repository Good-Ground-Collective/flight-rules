import { z } from "zod";
import { HeaderSafeTokenSchema } from "../../shared/header-safe-token/header-safe-token.schema.js";
import { JiraCloudIdSchema } from "../../tasks/jira-task-tracker/jira-cloud-id.schema.js";
import { LoginIdSchema, VerifierSchema } from "./login-secrets.schema.js";

const SiteSchema = z.object({ host: z.string().min(1), cloudId: JiraCloudIdSchema, name: z.string() });

/** The sites a login covers, never none, with the one chosen at sign-in first. */
export const SignedInSitesSchema = z.tuple([SiteSchema], SiteSchema);

const JiraLoginDetailsSchema = z.object({
  service: z.url().describe("The sign-in service that renews this login"),
  login: z.string().min(1).describe("The sealed login, which is no use without the verifier"),
  accessToken: z.object({
    value: HeaderSafeTokenSchema,
    expiresAt: z.iso.datetime(),
    scope: z.string(),
  }),
  sites: SignedInSitesSchema,
  signedInAt: z.iso.datetime(),
  renewedAt: z.iso.datetime(),
  refusedAt: z.iso.datetime().optional().describe("When the service refused this login, which has then ended"),
  retryAt: z.iso.datetime().optional().describe("No renewal is to be asked for before this time"),
});

/** A login as it is saved. The verifier is here only where there is no keychain to hold it. */
export const JiraLoginSchema = JiraLoginDetailsSchema.extend({
  version: z.literal(1),
  id: LoginIdSchema,
  generation: z.int().positive().describe("Goes up by one each time the login is renewed"),
  verifier: z.discriminatedUnion("keptIn", [
    z.object({ keptIn: z.literal("keychain") }),
    z.object({ keptIn: z.literal("file"), value: VerifierSchema }),
  ]),
});

/** What a sign-in has in hand, before it is decided where the verifier is kept. */
export const NewJiraLoginSchema = JiraLoginDetailsSchema.extend({ verifier: VerifierSchema });

export const JiraLoginFileSchema = z
  .string()
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      context.addIssue({ code: "custom", message: "not JSON" });
      return z.NEVER;
    }
  })
  .pipe(JiraLoginSchema);

export type JiraLogin = z.infer<typeof JiraLoginSchema>;
export type NewJiraLogin = z.input<typeof NewJiraLoginSchema>;
