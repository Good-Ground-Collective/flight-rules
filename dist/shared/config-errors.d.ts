export declare class RepositoriesInFileScopeError extends Error {
    name: string;
    constructor(path: string);
}
export declare class RepositoryEntryFormatError extends Error {
    name: string;
    constructor(item: string);
}
export declare class PrivateKeyPathInProjectScopeError extends Error {
    name: string;
    constructor(path?: string);
}
