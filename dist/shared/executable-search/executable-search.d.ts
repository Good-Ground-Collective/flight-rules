/** Finds the programs a person's `PATH` holds. */
export interface ExecutableSearch {
    /** The path of the first of these names that can be run, trying each name in every folder before the next. */
    find(names: string[]): string | undefined;
}
