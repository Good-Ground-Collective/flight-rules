import { z } from 'zod';
import { type MissionRun, type MissionRunKey } from './mission-run.schema.js';
declare const MissionRunStorePropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    home: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export type MissionRunStoreProps = z.input<typeof MissionRunStorePropsSchema>;
/**
 * Keeps one JSON file per started mission under
 * `$XDG_STATE_HOME/flight-rules/missions/runs/` (default
 * `~/.local/state/flight-rules/missions/runs/`), keyed by the checkout's git
 * top level, the scope and the id. Another person has another state folder,
 * and another checkout has another top level, so a lookup never returns their
 * run. A file whose recorded key differs from the one asked for is ignored.
 */
export declare class MissionRunStore {
    private readonly env;
    private readonly home;
    constructor(props?: MissionRunStoreProps);
    folder(): string;
    read(key: MissionRunKey): MissionRun | undefined;
    write(run: MissionRun): void;
    remove(key: MissionRunKey): void;
    /** Removes every run stored for one checkout and returns the keys it removed; a malformed file is left alone. */
    removeCheckout(repositoryRoot: string): MissionRunKey[];
    private readFile;
    private pathFor;
}
export {};
