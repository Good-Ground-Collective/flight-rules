import type { OperationSummary } from "../operation-registry.js";
/** One way to write an operation as a command: its own route or one of its aliases. */
export interface OperationRoute {
    words: string[];
    command: string;
    operationId: string;
    shape: string;
}
export interface OperationCommand {
    operation: OperationSummary;
    command: string;
}
