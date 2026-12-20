import { z } from "zod";
import type { ActingIdentity } from "../github-app/acting-identity.schema.js";
import type { ExecFileFn } from "../pr/pull-request-host/exec-file.js";
import type { OperationDescriptor } from "./operation-registry.js";
declare const propsSchema: z.ZodObject<{
    getIdentity: z.ZodCustom<() => ActingIdentity, () => ActingIdentity>;
    cwd: z.ZodString;
    env: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    execFileFn: z.ZodOptional<z.ZodCustom<ExecFileFn, ExecFileFn>>;
}, z.core.$strict>;
export interface IdentityOperations {
    operations(): OperationDescriptor[];
}
/** Tells a skill which login its commands are running as. */
export declare class DefaultIdentityOperations implements IdentityOperations {
    private readonly getIdentity;
    private readonly execFileFn;
    constructor(props: z.input<typeof propsSchema>);
    operations(): OperationDescriptor[];
    private whoami;
    private readOwner;
}
export {};
