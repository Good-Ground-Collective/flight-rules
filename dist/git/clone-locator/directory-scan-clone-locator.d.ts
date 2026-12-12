import { z } from 'zod';
import type { CloneLocator } from './clone-locator.js';
import type { CloneLocation } from './clone-locator.schema.js';
declare const PropsSchema: z.ZodObject<{
    roots: z.ZodDefault<z.ZodArray<z.ZodString>>;
    repositories: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
    home: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export type DirectoryScanCloneLocatorProps = z.input<typeof PropsSchema>;
/**
 * Finds clones by scanning the configured roots for main checkouts whose
 * `origin` remote names the repository. The owner and name decide a match, so
 * SSH host aliases still match and a fork, which has a different owner, does
 * not. Each root is scanned at most once per instance.
 */
export declare class DirectoryScanCloneLocator implements CloneLocator {
    private readonly props;
    private index;
    constructor(props?: DirectoryScanCloneLocatorProps);
    locate(repository: string): Promise<CloneLocation>;
    private checkConfigured;
    private scannedClones;
    private scanRoots;
    private scan;
    private originOf;
    private originUrl;
    private resolveHomePath;
}
export {};
