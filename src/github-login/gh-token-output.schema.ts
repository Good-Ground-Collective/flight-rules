import { z } from "zod";

/** What `gh auth token` prints: the token on a line of its own. */
export const GhTokenOutputSchema = z.string().trim().min(1);
