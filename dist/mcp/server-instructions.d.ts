import { type ToolGroup } from "../operations/operation.schema.js";
export interface ServerInstructions {
    compose(groups: readonly ToolGroup[] | undefined): string;
}
/** Codex keeps only the first 512 characters, so each text opens with what the tools work on. */
export declare class CatalogServerInstructions implements ServerInstructions {
    compose(groups: readonly ToolGroup[] | undefined): string;
}
export declare const serverInstructions: ServerInstructions;
