import { z } from "zod";

export const maxRegisteredWorktrees = 200;

export const WorktreeTicketSchema = z
  .string()
  .min(1)
  .refine((ticket) => ticket.trim() !== "" && !/[/\\]|\.\./.test(ticket), {
    message: "a ticket id cannot be blank or contain '/', '\\' or '..'",
  });

export const WorktreeRecordSchema = z.object({
  ticket: WorktreeTicketSchema,
  path: z.string().min(1).describe("Absolute directory of the worktree; stored relative to the main checkout"),
  branch: z.string().min(1),
  base: z.string().min(1),
  createdAt: z.iso.datetime(),
  missionScope: z.string().min(1).optional(),
  missionId: z.string().min(1).optional(),
});

export type WorktreeRecord = z.infer<typeof WorktreeRecordSchema>;

export const StoredWorktreesSchema = z.object({
  v: z.literal(1),
  worktrees: z.array(WorktreeRecordSchema.extend({ path: z.string().min(1).describe("Relative to the main checkout") })).max(maxRegisteredWorktrees),
});
