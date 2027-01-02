import { ToolGroupSchema, type ToolGroup } from "../operations/operation.schema.js";
import { toolGroupCatalog } from "../operations/tool-group-catalog.js";

export interface ServerInstructions {
  compose(groups: readonly ToolGroup[] | undefined): string;
}

/** Codex keeps only the first 512 characters, so each text opens with what the tools work on. */
export class CatalogServerInstructions implements ServerInstructions {
  compose(groups: readonly ToolGroup[] | undefined): string {
    const subjects = toolGroupCatalog.subjects(groups ?? ToolGroupSchema.options).join(", and ");
    const opening = `flight-rules works with a team's ${subjects}.`;

    if (groups === undefined)
      return `${opening} It also works with the acting identity, and the repository's git, branch names, commit messages, configuration, charters and docs, RFCs, checks, QA and reviews. A tool that writes works only if it was allowed when the server started.`;

    return `${opening} A tool that writes is listed only if it was allowed when the server started.`;
  }
}

export const serverInstructions: ServerInstructions = new CatalogServerInstructions();
