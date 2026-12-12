import { z } from "zod";
declare const FlightRulesHomePropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    home: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export type FlightRulesHomeProps = z.input<typeof FlightRulesHomePropsSchema>;
/**
 * Where flight-rules keeps its own state: `$FLIGHT_RULES_HOME` when set,
 * otherwise `.flight-rules` in the user's home directory. State that belongs
 * to no single repository, such as a mission that spans several, lives here.
 */
export declare class FlightRulesHome {
    private readonly env;
    private readonly home;
    constructor(props?: FlightRulesHomeProps);
    root(): string;
    path(...parts: string[]): string;
}
export {};
