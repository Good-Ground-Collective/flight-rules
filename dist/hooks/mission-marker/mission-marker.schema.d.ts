import { z } from "zod";
export declare const MissionScopeSchema: z.ZodEnum<{
    epic: "epic";
    initiative: "initiative";
}>;
export type MissionScope = z.infer<typeof MissionScopeSchema>;
export declare const MissionIdSchema: z.ZodString;
/** A repository a mission has touched: its `owner/repo` from the origin remote and the main checkout it lives in. */
export declare const MissionRepositorySchema: z.ZodObject<{
    repository: z.ZodString;
    mainCheckout: z.ZodString;
}, z.core.$strip>;
export type MissionRepository = z.infer<typeof MissionRepositorySchema>;
export declare const MissionMarkerSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    harness: z.ZodEnum<{
        codex: "codex";
        "claude-code": "claude-code";
    }>;
    sessionId: z.ZodString;
    scope: z.ZodEnum<{
        epic: "epic";
        initiative: "initiative";
    }>;
    id: z.ZodString;
    repositoryRoot: z.ZodOptional<z.ZodString>;
    launchDir: z.ZodOptional<z.ZodString>;
    trackerIdentity: z.ZodOptional<z.ZodString>;
    repositories: z.ZodOptional<z.ZodArray<z.ZodObject<{
        repository: z.ZodString;
        mainCheckout: z.ZodString;
    }, z.core.$strip>>>;
    startedAt: z.ZodString;
    consecutiveBlocks: z.ZodNumber;
    lastFingerprint: z.ZodNullable<z.ZodString>;
}, z.core.$loose>;
export type MissionMarker = z.infer<typeof MissionMarkerSchema>;
export declare const MissionMarkerPatchSchema: z.ZodObject<{
    consecutiveBlocks: z.ZodOptional<z.ZodNumber>;
    lastFingerprint: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, z.core.$loose>;
export type MissionMarkerPatch = z.infer<typeof MissionMarkerPatchSchema>;
