import { z } from "zod";

export const TreeChangeSchema = z.object({
  path: z.string(),
  oldMode: z.string().describe("Git file mode before the commit; 000000 for a path the commit adds"),
  newMode: z.string().describe("Git file mode after the commit; 000000 for a path the commit deletes"),
  newSha: z.string().describe("Object the path holds after the commit"),
});

export type TreeChange = z.infer<typeof TreeChangeSchema>;
