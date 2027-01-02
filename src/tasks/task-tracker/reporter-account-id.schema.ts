import { z } from "zod";

/** The account id of a reporter, wherever one is supplied: surrounding space is dropped and a blank one is refused. */
export const ReporterAccountIdSchema = z.string().trim().min(1);
