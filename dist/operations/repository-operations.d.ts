import { z } from "zod";
import type { CloneLocator } from "../git/clone-locator/clone-locator.js";
import type { OperationDescriptor } from "./operation-registry.js";
declare const PropsSchema: z.ZodObject<{
    getCloneLocator: z.ZodCustom<() => CloneLocator, () => CloneLocator>;
}, z.core.$strip>;
export interface RepositoryOperations {
    operations(): OperationDescriptor[];
}
/** Operations over the repositories a developer has cloned locally. */
export declare class DefaultRepositoryOperations implements RepositoryOperations {
    private readonly props;
    constructor(props: z.input<typeof PropsSchema>);
    operations(): OperationDescriptor[];
}
export {};
