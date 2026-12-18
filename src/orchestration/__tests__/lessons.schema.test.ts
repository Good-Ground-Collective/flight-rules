import { describe, expect, it } from "vitest";
import { LessonSchema, LessonsSchema } from "../lessons.schema.js";

const lesson = { note: "The suite needs a build first", usefulWhen: "Running the tests" };

describe("lessons schema", () => {
  it("accepts up to 5 lessons", () => {
    expect(LessonsSchema.parse(Array(5).fill(lesson))).toHaveLength(5);
    expect(LessonsSchema.parse([])).toEqual([]);
  });

  it("rejects a sixth lesson", () => {
    expect(LessonsSchema.safeParse(Array(6).fill(lesson)).success).toBe(false);
  });

  it("accepts a 500-character field", () => {
    expect(
      LessonSchema.safeParse({ note: "n".repeat(500), usefulWhen: "u".repeat(500) }).success,
    ).toBe(true);
  });

  it.each(["note", "usefulWhen"] as const)("rejects an empty or 501-character %s", (field) => {
    expect(LessonSchema.safeParse({ ...lesson, [field]: "" }).success).toBe(false);
    expect(LessonSchema.safeParse({ ...lesson, [field]: "x".repeat(501) }).success).toBe(false);
  });

  it.each(["note", "usefulWhen"] as const)("rejects a whitespace-only %s", (field) => {
    expect(LessonSchema.safeParse({ ...lesson, [field]: " \n\t " }).success).toBe(false);
  });

  it("rejects an unknown field", () => {
    expect(LessonSchema.safeParse({ ...lesson, extra: "no" }).success).toBe(false);
  });
});
