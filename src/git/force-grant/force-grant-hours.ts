import { z } from "zod";

export const defaultForceGrantHours = 8;
export const maxForceGrantHours = 24;

/** How long a force grant lasts: whole hours from 1 to 24, defaulting to 8. */
export const ForceGrantHoursSchema = z.coerce
  .number()
  .int("hours must be a whole number")
  .min(1, "hours must be at least 1")
  .max(maxForceGrantHours, `hours must be at most ${maxForceGrantHours}`)
  .default(defaultForceGrantHours);
