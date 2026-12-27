import { z } from "zod";

/** Where an agent may run an entity's work: in a container, or on the raw host (docs/layered-body-format.md). */
export const SandboxSchema = z.enum(["host", "container"]);
