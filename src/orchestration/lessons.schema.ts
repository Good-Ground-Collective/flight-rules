import { z } from "zod";

export const LessonSchema = z.strictObject({
  note: z.string().min(1).max(500),
  usefulWhen: z.string().min(1).max(500),
});
export const LessonsSchema = z.array(LessonSchema).max(5);

export type Lesson = z.infer<typeof LessonSchema>;
