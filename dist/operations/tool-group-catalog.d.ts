import { type ToolGroup } from "./operation.schema.js";
export interface ToolGroupOperations {
    subject: string;
    reads: readonly string[];
    nonDestructiveWrites: readonly string[];
    destructiveWrites: readonly string[];
}
/**
 * The operations each tool group offers. A write is destructive when it edits,
 * closes, removes or merges what is already there.
 */
export declare const toolGroupOperations: Readonly<Record<ToolGroup, ToolGroupOperations>>;
export interface ToolGroupCatalog {
    operationIds(groups: readonly ToolGroup[]): ReadonlySet<string>;
    isDestructive(operationId: string): boolean;
    subjects(groups: readonly ToolGroup[]): string[];
}
/** Answers what the tool groups hold and which operations can overwrite or remove work. */
export declare class StaticToolGroupCatalog implements ToolGroupCatalog {
    operationIds(groups: readonly ToolGroup[]): ReadonlySet<string>;
    isDestructive(operationId: string): boolean;
    subjects(groups: readonly ToolGroup[]): string[];
}
export declare const toolGroupCatalog: ToolGroupCatalog;
