import { z } from "zod";
export declare const scopeLeaseTtlMs: number;
export declare const checkoutLeaseTtlMs: number;
export declare const checkoutLeaseRenewalIntervalMs = 30000;
export declare const scopeLeaseHeartbeatIntervalMs = 30000;
export declare const repositoryLeaseMaxLifetimeMs: number;
export declare const LeaseHolderSchema: z.ZodObject<{
    sessionId: z.ZodString;
    harness: z.ZodString;
    host: z.ZodString;
}, z.core.$strip>;
export type LeaseHolder = z.infer<typeof LeaseHolderSchema>;
export declare const LeaseKeySchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    kind: z.ZodLiteral<"scope">;
    trackerIdentity: z.ZodOptional<z.ZodString>;
    scope: z.ZodEnum<{
        epic: "epic";
        initiative: "initiative";
    }>;
    id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    kind: z.ZodLiteral<"checkout">;
}, z.core.$strip>], "kind">;
export type LeaseKey = z.infer<typeof LeaseKeySchema>;
export declare const RepositoryLeaseSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    kind: z.ZodEnum<{
        checkout: "checkout";
        scope: "scope";
    }>;
    trackerIdentity: z.ZodOptional<z.ZodString>;
    scope: z.ZodOptional<z.ZodEnum<{
        epic: "epic";
        initiative: "initiative";
    }>>;
    id: z.ZodOptional<z.ZodString>;
    holder: z.ZodObject<{
        sessionId: z.ZodString;
        harness: z.ZodString;
        host: z.ZodString;
    }, z.core.$strip>;
    acquiredAt: z.ZodISODateTime;
    renewedAt: z.ZodISODateTime;
    expiresAt: z.ZodISODateTime;
}, z.core.$strip>;
export type RepositoryLease = z.infer<typeof RepositoryLeaseSchema>;
export type LeaseAcquisition = {
    acquired: true;
    lease: RepositoryLease;
} | {
    acquired: false;
    lease: RepositoryLease;
};
