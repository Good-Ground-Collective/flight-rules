/** Raised when an initiative's body and metadata together are too long for its GitHub Project README. */
export declare class ProjectReadmeTooLongError extends Error {
    name: string;
    constructor(props: {
        length: number;
        limit: number;
    });
}
