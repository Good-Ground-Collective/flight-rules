import { z } from "zod";

/** A port on this computer that the browser can be sent back to without special rights. */
export const SignInPortSchema = z.int().min(1024).max(65_535);
