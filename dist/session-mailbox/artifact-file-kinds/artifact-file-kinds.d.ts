import type { agentArtifactKinds, agentArtifactMediaTypes } from "@good-ground-collective/agentic-communication-standards";
export interface ArtifactFileKind {
    kind: (typeof agentArtifactKinds)[number];
    mediaType: (typeof agentArtifactMediaTypes)[number];
}
export interface ArtifactFileKinds {
    /** The kind and media type a file's extension names; throws a named error for any other extension. */
    of(path: string): ArtifactFileKind;
}
export declare class ExtensionArtifactFileKinds implements ArtifactFileKinds {
    of(path: string): ArtifactFileKind;
}
export declare const artifactFileKinds: ArtifactFileKinds;
