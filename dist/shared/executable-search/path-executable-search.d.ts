import type { ExecutableSearch } from "./executable-search.js";
import { type PathExecutableSearchProps } from "./path-executable-search.schema.js";
export declare class PathExecutableSearch implements ExecutableSearch {
    private readonly env;
    constructor(props: PathExecutableSearchProps);
    find(names: string[]): string | undefined;
    private runnable;
}
