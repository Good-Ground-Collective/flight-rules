export declare class UnrecognisedRepositoryUrlError extends Error {
    readonly repositoryUrl: string;
    name: string;
    constructor(repositoryUrl: string);
}
