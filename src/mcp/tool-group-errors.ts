import type { ToolGroup } from "../operations/operation.schema.js";

export class BlanketWriteGrantError extends Error {
  override name = "BlanketWriteGrantError";

  constructor() {
    super(
      "--allow-effect write cannot be used with --tools. Name each write with --allow-operation <id>.",
    );
  }
}

export class UnofferedOperationError extends Error {
  override name = "UnofferedOperationError";

  constructor(props: { operationIds: readonly string[]; groups: readonly ToolGroup[] }) {
    const { operationIds, groups } = props;
    super(
      `--allow-operation names no tool in the chosen groups (${groups.join(", ")}): ${operationIds.join(", ")}`,
    );
  }
}
