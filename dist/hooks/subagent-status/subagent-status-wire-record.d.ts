import { type SubagentStatus } from "@good-ground-collective/agentic-communication-standards";
/**
 * Maps a record between its camelCase form in memory and the wire form on
 * disk, so the rest of the recorder never sees a snake_case key. The wire keys
 * come from the standards' schema shape; each is renamed in place, so key order
 * and every unknown field survive a read and rewrite. Only an unknown wire key
 * spelled like a known key's camelCase form is lost, because the standards'
 * own parse drops it.
 */
export declare class SubagentStatusWireRecord {
    private static readonly WIRE_KEYS;
    private static readonly WIRE_TO_CAMEL;
    private static readonly CAMEL_TO_WIRE;
    static toWire(record: SubagentStatus): Record<string, unknown>;
    /**
     * The standards' parse puts the known keys first, so the file's own key
     * order is taken from the raw JSON and the values from the parsed record.
     */
    static fromWire(raw: unknown, parsed: SubagentStatus): SubagentStatus;
}
