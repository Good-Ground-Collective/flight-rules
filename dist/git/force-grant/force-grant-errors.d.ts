/** A force grant was asked for outside a git repository, so there is nowhere to record it. */
export declare class ForceGrantRepositoryError extends Error {
    name: string;
    readonly cwd: string;
    constructor(props: {
        cwd: string;
        cause?: unknown;
    });
}
