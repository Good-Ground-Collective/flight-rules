import { z } from "zod";

export const InstallationIdsSchema = z.record(z.string(), z.number());
