import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  evidenceManifestValidator,
  type EvidenceManifest,
} from "@good-ground-collective/agentic-communication-standards";
import { EvidenceManifestInvalidError } from "./evidence-manifest-invalid-error.js";

/** Checks a `manifest.json` against the evidence manifest contract owned by the standards package, leaving the file untouched. */
export class FileEvidenceManifestValidator {
  /** Reads the manifest at a path, or at `manifest.json` inside a directory, and returns it when it follows the contract. */
  validate(location: string): { path: string; manifest: EvidenceManifest } {
    const path = this.manifestPath(location);
    const document = this.parse(path);
    const result = evidenceManifestValidator.validate(document);
    if (result.ok) return { path, manifest: result.value };

    const problems = result.problems
      .map((problem) => `${problem.path === "" ? "(manifest)" : problem.path}: ${problem.message}`)
      .join("; ");
    throw new EvidenceManifestInvalidError(`${path} does not follow the evidence manifest contract: ${problems}`);
  }

  private manifestPath(location: string): string {
    try {
      return statSync(location).isDirectory() ? join(location, "manifest.json") : location;
    } catch (error) {
      throw new EvidenceManifestInvalidError(`${location} ${this.isMissing(error) ? "does not exist" : "cannot be accessed"}`, {
        cause: error,
      });
    }
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Error && "code" in error && error.code === "ENOENT";
  }

  private parse(path: string): unknown {
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch (error) {
      throw new EvidenceManifestInvalidError(`${path} ${this.isMissing(error) ? "does not exist" : "cannot be read"}`, {
        cause: error,
      });
    }
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new EvidenceManifestInvalidError(`${path} is not valid JSON`, { cause: error });
    }
  }
}
