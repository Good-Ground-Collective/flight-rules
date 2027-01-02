import type { ToolGroup } from "../operations/operation.schema.js";
export declare class BlanketWriteGrantError extends Error {
    name: string;
    constructor();
}
export declare class UnofferedOperationError extends Error {
    name: string;
    constructor(props: {
        operationIds: readonly string[];
        groups: readonly ToolGroup[];
    });
}
