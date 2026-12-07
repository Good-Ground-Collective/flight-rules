import type { agentArtifactKinds, agentArtifactMediaTypes } from "@good-ground-collective/agentic-communication-standards";
import { extname } from "node:path";
import { ShowUsageError } from "../errors.js";

export interface ArtifactFileKind {
  kind: (typeof agentArtifactKinds)[number];
  mediaType: (typeof agentArtifactMediaTypes)[number];
}

export interface ArtifactFileKinds {
  /** The kind and media type a file's extension names; throws a named error for any other extension. */
  of(path: string): ArtifactFileKind;
}

const kindByExtension: Record<string, ArtifactFileKind> = {
  ".md": { kind: "markdown", mediaType: "text/markdown" },
  ".html": { kind: "html", mediaType: "text/html" },
  ".mmd": { kind: "mermaid", mediaType: "text/vnd.mermaid" },
  ".mermaid": { kind: "mermaid", mediaType: "text/vnd.mermaid" },
  ".png": { kind: "image", mediaType: "image/png" },
  ".jpg": { kind: "image", mediaType: "image/jpeg" },
  ".webp": { kind: "image", mediaType: "image/webp" },
  ".svg": { kind: "image", mediaType: "image/svg+xml" },
};

export class ExtensionArtifactFileKinds implements ArtifactFileKinds {
  of(path: string): ArtifactFileKind {
    const found = kindByExtension[extname(path).toLowerCase()];
    if (found === undefined) {
      throw new ShowUsageError(`Unsupported artifact file extension "${extname(path)}" on ${path}: use ${Object.keys(kindByExtension).join(", ")}`);
    }
    return found;
  }
}

export const artifactFileKinds: ArtifactFileKinds = new ExtensionArtifactFileKinds();
