/** The frozen-lockfile install exited with an error. */
export declare class PackageInstallError extends Error {
    name: string;
    readonly manager: string;
    readonly directory: string;
    constructor(props: {
        manager: string;
        directory: string;
        cause?: unknown;
    });
}
