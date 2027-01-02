import { z } from "zod";

/** A token that can go in an Authorization header: a single run of printable ASCII characters. */
export const JiraAccessTokenSchema = z.string().regex(/^[\x21-\x7e]+$/);
