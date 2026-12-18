import { z } from "zod";
import { OrchestrationTextSchema } from "./orchestration.schema.js";

const LessonTextSchema = OrchestrationTextSchema.pipe(z.string().max(500));

export const LessonSchema = z.strictObject({
  note: LessonTextSchema,
  usefulWhen: LessonTextSchema,
});
export const LessonsSchema = z.array(LessonSchema).max(5);

export type Lesson = z.infer<typeof LessonSchema>;
