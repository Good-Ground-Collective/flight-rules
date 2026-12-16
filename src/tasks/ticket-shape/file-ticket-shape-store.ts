import { readdirSync, readFileSync, statSync } from "node:fs";
import { z } from "zod";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
import type { LoadedJiraMapping } from "./loaded-jira-mapping.js";
import type { TicketShapeLoad } from "./ticket-shape-load.js";
import type { TicketShapeLookup } from "./ticket-shape-lookup.js";
import type { TicketShapeStore } from "./ticket-shape-store.js";
import { TicketShapeJsonSchema } from "./ticket-shape.schema.js";

const FileTicketShapeStorePropsSchema = z.object({
  home: z.instanceof(FlightRulesHome).default(() => new FlightRulesHome()),
});
export type FileTicketShapeStoreProps = z.input<typeof FileTicketShapeStorePropsSchema>;

/**
 * Reads the ticket shape mappings in the flight-rules home folder:
 * `config.json` first, then every `*.json` in `config.d/` in file-name order.
 * Both are optional. A symlink to a regular file counts as that file; a
 * broken link, or one to anything else, is reported as a problem naming the
 * link. A file that cannot be read or does not validate contributes no
 * mappings and is reported as a problem naming it; the other files still
 * load. Sites compare by host name, so `https://example.atlassian.net/` and
 * `example.atlassian.net` are the same site and a port is ignored, and
 * project keys and issue type names compare case-insensitively. When
 * mappings overlap, the later one wins, and a mapping that lists the issue
 * type beats one that covers every type.
 *
 * The folder is read once per instance, on first use. An instance does not
 * see files edited after that first load; create a new instance to re-read.
 */
export class FileTicketShapeStore implements TicketShapeStore {
  private readonly home: FlightRulesHome;
  private loaded: TicketShapeLoad | undefined;

  constructor(props: FileTicketShapeStoreProps = {}) {
    this.home = FileTicketShapeStorePropsSchema.parse(props).home;
  }

  load(): TicketShapeLoad {
    this.loaded ??= this.read();
    return this.loaded;
  }

  find(lookup: TicketShapeLookup): LoadedJiraMapping | undefined {
    const site = this.siteHost(lookup.site);
    const project = lookup.project.trim().toLowerCase();
    const issueType = lookup.issueType?.trim().toLowerCase();

    const inProject = this.load().mappings.filter(
      (mapping) => mapping.site === site && mapping.project.toLowerCase() === project,
    );
    const listingType = inProject.filter(
      (mapping) =>
        issueType !== undefined &&
        (mapping.issueTypes ?? []).some((type) => type.toLowerCase() === issueType),
    );
    const coveringEveryType = inProject.filter((mapping) => mapping.issueTypes === undefined);

    return listingType.at(-1) ?? coveringEveryType.at(-1);
  }

  private read(): TicketShapeLoad {
    const result: TicketShapeLoad = { mappings: [], problems: [] };
    const files = [this.home.path("config.json"), ...this.shapeFilesInDirectory(result)];

    for (const file of files) {
      const text = this.readIfPresent(file, result);
      if (text === undefined) continue;

      const parsed = TicketShapeJsonSchema.safeParse(text);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const where = issue.path.length === 0 ? "" : `${issue.path.join(".")}: `;
          result.problems.push({ file, reason: `${where}${issue.message}` });
        }
        continue;
      }

      for (const mapping of parsed.data.jira) {
        result.mappings.push({ ...mapping, site: this.siteHost(mapping.site), file });
      }
    }

    return result;
  }

  private shapeFilesInDirectory(result: TicketShapeLoad): string[] {
    const directory = this.home.path("config.d");
    let names: string[];
    try {
      names = readdirSync(directory)
        .filter((name) => name.endsWith(".json"))
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    } catch (error) {
      if (this.isMissing(error)) return [];
      result.problems.push({ file: directory, reason: `cannot list directory: ${this.messageOf(error)}` });
      return [];
    }

    const files: string[] = [];
    for (const name of names) {
      const file = this.home.path("config.d", name);
      const problem = this.regularFileProblem(file);
      if (problem === undefined) files.push(file);
      else result.problems.push({ file, reason: problem });
    }
    return files;
  }

  private regularFileProblem(file: string): string | undefined {
    try {
      return statSync(file).isFile() ? undefined : "cannot read file: not a regular file";
    } catch (error) {
      return this.isMissing(error)
        ? "cannot read file: broken symbolic link"
        : `cannot read file: ${this.messageOf(error)}`;
    }
  }

  private readIfPresent(file: string, result: TicketShapeLoad): string | undefined {
    try {
      return readFileSync(file, "utf8");
    } catch (error) {
      if (!this.isMissing(error)) {
        result.problems.push({ file, reason: `cannot read file: ${this.messageOf(error)}` });
      }
      return undefined;
    }
  }

  private siteHost(site: string): string {
    const trimmed = site.trim();
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      return new URL(withScheme).hostname.toLowerCase();
    } catch {
      return trimmed.toLowerCase();
    }
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Error && "code" in error && error.code === "ENOENT";
  }

  private messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
