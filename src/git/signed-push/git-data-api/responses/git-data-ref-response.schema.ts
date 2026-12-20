import { z } from "zod";
import { GitDataRefObjectSchema } from "./git-data-ref-object.schema.js";

export const GitDataRefResponseSchema = z.object({ object: GitDataRefObjectSchema });
