import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  evidenceManifestValidator,
  type EvidenceManifest,
} from "@good-ground-collective/agentic-communication-standards";

export class EvidenceManifestInvalidError extends Error {
  override name = "EvidenceManifestInvalidError";
}

/** Checks a `manifest.json` against the evidence manifest contract owned by the standards package, leaving the file untouched. */
export class EvidenceManifestFile {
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
    } catch {
      throw new EvidenceManifestInvalidError(`${location} does not exist`);
    }
  }

  private parse(path: string): unknown {
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      throw new EvidenceManifestInvalidError(`${path} cannot be read`);
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new EvidenceManifestInvalidError(`${path} is not valid JSON`);
    }
  }
}
