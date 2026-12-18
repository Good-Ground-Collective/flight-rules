import { z } from "zod";
export declare const LessonSchema: z.ZodObject<{
    note: z.ZodPipe<z.ZodString, z.ZodString>;
    usefulWhen: z.ZodPipe<z.ZodString, z.ZodString>;
}, z.core.$strict>;
export declare const LessonsSchema: z.ZodArray<z.ZodObject<{
    note: z.ZodPipe<z.ZodString, z.ZodString>;
    usefulWhen: z.ZodPipe<z.ZodString, z.ZodString>;
}, z.core.$strict>>;
export type Lesson = z.infer<typeof LessonSchema>;
