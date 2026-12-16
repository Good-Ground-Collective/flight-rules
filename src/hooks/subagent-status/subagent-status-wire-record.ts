import { subagentStatus, type SubagentStatus } from "@good-ground-collective/agentic-communication-standards";

/**
 * Maps a record between its camelCase form in memory and the wire form on
 * disk, so the rest of the recorder never sees a snake_case key. The wire keys
 * come from the standards' schema shape; each is renamed in place, so key order
 * and every unknown field survive a read and rewrite. Only an unknown wire key
 * spelled like a known key's camelCase form is lost, because the standards'
 * own parse drops it.
 */
export class SubagentStatusWireRecord {
  private static readonly WIRE_KEYS: string[] = Object.keys(subagentStatus.schema.in.shape);
  private static readonly WIRE_TO_CAMEL: ReadonlyMap<string, string> = new Map(
    SubagentStatusWireRecord.WIRE_KEYS.map((key) => [key, key.replace(/_([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase())]),
  );
  private static readonly CAMEL_TO_WIRE: ReadonlyMap<string, string> = new Map([...SubagentStatusWireRecord.WIRE_TO_CAMEL].map(([wire, camel]) => [camel, wire]));

  static toWire(record: SubagentStatus): Record<string, unknown> {
    return Object.fromEntries(Object.entries(record).map(([key, value]) => [SubagentStatusWireRecord.CAMEL_TO_WIRE.get(key) ?? key, value]));
  }

  /**
   * The standards' parse puts the known keys first, so the file's own key
   * order is taken from the raw JSON and the values from the parsed record.
   */
  static fromWire(raw: unknown, parsed: SubagentStatus): SubagentStatus {
    if (typeof raw !== "object" || raw === null) return parsed;
    const order = Object.keys(raw).flatMap((key) => {
      const known = SubagentStatusWireRecord.WIRE_TO_CAMEL.get(key);
      if (known !== undefined) return [known];
      return SubagentStatusWireRecord.CAMEL_TO_WIRE.has(key) ? [] : [key];
    });
    return { ...Object.fromEntries(order.map((key) => [key, undefined])), ...parsed };
  }
}
