import { z } from "zod";
export declare const defaultForceGrantHours = 8;
export declare const maxForceGrantHours = 24;
/** How long a force grant lasts: whole hours from 1 to 24, defaulting to 8. */
export declare const ForceGrantHoursSchema: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
