import { z } from "zod";
import { LoopbackBrowserSignInPropsSchema } from "../../browser-sign-in/loopback-browser-sign-in.schema.js";
import { SignInPortSchema } from "../../browser-sign-in/sign-in-port.schema.js";
import { DesktopBrowserOpenerPropsSchema } from "../../browser-opener/desktop-browser-opener.schema.js";
import { InvalidSignInPortError } from "./auth-errors.js";

export const AuthCommandPropsSchema = LoopbackBrowserSignInPropsSchema.extend({
  env: z.record(z.string(), z.string().optional()).default(() => ({ ...process.env })),
  openPath: DesktopBrowserOpenerPropsSchema.shape.openPath,
  input: z
    .custom<NodeJS.ReadableStream & { isTTY?: boolean }>((value) => typeof value === "object" && value !== null)
    .default(() => process.stdin)
    .describe("Where the person types; only a terminal is read"),
  output: z
    .custom<NodeJS.WritableStream>((value) => typeof value === "object" && value !== null)
    .default(() => process.stdout)
    .describe("Gets the result"),
  errorOutput: z
    .custom<NodeJS.WritableStream>((value) => typeof value === "object" && value !== null)
    .default(() => process.stderr)
    .describe("Gets prompts and progress"),
  configuredValues: z
    .custom<() => Record<string, unknown>>((value) => typeof value === "function")
    .describe("The merged flight-rules config, complete or not"),
});

export type AuthCommandProps = z.input<typeof AuthCommandPropsSchema>;

export const LoginOptionsSchema = z.object({
  site: z.string().optional(),
  port: z
    .string()
    .transform((text) => {
      const port = SignInPortSchema.safeParse(/^\d+$/.test(text) ? Number(text) : undefined);
      if (!port.success) throw new InvalidSignInPortError();
      return port.data;
    })
    .optional(),
  browser: z.boolean(),
});
