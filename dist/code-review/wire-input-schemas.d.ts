import { z } from "zod";
/** Reads the wire half of a standards contract schema, whose keys are the contract's own snake_case. */
export interface WireInputSchemas {
    of<Schema extends z.ZodType>(schema: Schema): z.ZodType<z.input<Schema>, z.input<Schema>>;
}
/**
 * The standards publish each contract as a Zod pipe whose input is the wire shape and whose output renames
 * keys to camelCase. Stored markers and the review a reviewer writes stay on the wire shape, so this
 * rebuilds a standards schema with every pipe replaced by its input, keeping each limit and pattern. The
 * standards' pipes only rename keys, so rebuilding from the input drops no checks.
 */
export declare class ZodWireInputSchemas implements WireInputSchemas {
    of<Schema extends z.ZodType>(schema: Schema): z.ZodType<z.input<Schema>, z.input<Schema>>;
    /**
     * Replaces every pipe with its input. A wrapper it does not rebuild is refused if it holds a pipe,
     * rather than passed through with the pipe inside.
     */
    private rebuild;
    private containsPipe;
    private rebuildShape;
}
export declare const wireInputSchemas: WireInputSchemas;
