import { z } from "zod";

/** Reads the wire half of a standards contract schema, whose keys are the contract's own snake_case. */
export interface WireInputSchemas {
  of<Schema extends z.ZodType>(schema: Schema): z.ZodType<z.input<Schema>, z.input<Schema>>;
}

/**
 * The standards publish each contract as a Zod pipe whose input is the wire shape and whose output renames
 * keys to camelCase. Stored markers and the review a reviewer writes stay on the wire shape, so this
 * rebuilds a standards schema with every pipe replaced by its input, keeping each limit and pattern.
 */
export class ZodWireInputSchemas implements WireInputSchemas {
  of<Schema extends z.ZodType>(schema: Schema): z.ZodType<z.input<Schema>, z.input<Schema>> {
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions, @typescript-eslint/no-unsafe-type-assertion -- rebuilding only drops pipes, so the result accepts exactly the standards schema's input
    return this.rebuild(schema) as z.ZodType<z.input<Schema>, z.input<Schema>>;
  }

  private rebuild(schema: z.core.$ZodType): z.core.$ZodType {
    if (schema instanceof z.ZodPipe) return this.rebuild(schema.in);
    if (schema instanceof z.ZodObject)
      return schema.clone({
        ...schema.def,
        shape: this.rebuildShape(schema.shape),
      });
    if (schema instanceof z.ZodArray)
      return schema.clone({
        ...schema.def,
        element: this.rebuild(schema.element),
      });
    if (schema instanceof z.ZodUnion) {
      return schema.clone({
        ...schema.def,
        options: schema.options.map((option) => this.rebuild(option)),
      });
    }
    if (schema instanceof z.ZodOptional) {
      return schema.clone({
        ...schema.def,
        innerType: this.rebuild(schema.unwrap()),
      });
    }
    return schema;
  }

  private rebuildShape(shape: Record<string, z.core.$ZodType>): Record<string, z.core.$ZodType> {
    return Object.fromEntries(
      Object.entries(shape).map(([key, field]) => [key, this.rebuild(field)]),
    );
  }
}

export const wireInputSchemas: WireInputSchemas = new ZodWireInputSchemas();
