import { type EvidenceManifest } from "@good-ground-collective/agentic-communication-standards";
/** Checks a `manifest.json` against the evidence manifest contract owned by the standards package, leaving the file untouched. */
export declare class FileEvidenceManifestValidator {
    /** Reads the manifest at a path, or at `manifest.json` inside a directory, and returns it when it follows the contract. */
    validate(location: string): {
        path: string;
        manifest: EvidenceManifest;
    };
    private manifestPath;
    private isMissing;
    private parse;
}
