import { z } from "zod";

export const LoginIdSchema = z.uuid().describe("Names one sign-in, in the login file and in the keychain");

export const VerifierSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/)
  .describe("The secret without which the sealed login cannot be renewed");
