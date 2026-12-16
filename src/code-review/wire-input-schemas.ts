import { z } from "zod";
import { UnsupportedWireSchemaError } from "./wire-input-schemas-errors.js";

/** Reads the wire half of a standards contract schema, whose keys are the contract's own snake_case. */
export interface WireInputSchemas {
  of<Schema extends z.ZodType>(schema: Schema): z.ZodType<z.input<Schema>, z.input<Schema>>;
}

/** Definition keys that hold another schema, so a schema carrying one may contain a pipe. */
const wrapperDefinitionKeys = [
  "innerType",
  "element",
  "options",
  "shape",
  "left",
  "right",
  "keyType",
  "valueType",
  "items",
  "in",
  "out",
  "catchall",
  "rest",
];

/**
 * The standards publish each contract as a Zod pipe whose input is the wire shape and whose output renames
 * keys to camelCase. Stored markers and the review a reviewer writes stay on the wire shape, so this
 * rebuilds a standards schema with every pipe replaced by its input, keeping each limit and pattern. The
 * standards' pipes only rename keys, so rebuilding from the input drops no checks.
 */
export class ZodWireInputSchemas implements WireInputSchemas {
  of<Schema extends z.ZodType>(schema: Schema): z.ZodType<z.input<Schema>, z.input<Schema>> {
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions, @typescript-eslint/no-unsafe-type-assertion -- rebuilding only drops pipes, so the result accepts exactly the standards schema's input
    return this.rebuild(schema) as z.ZodType<z.input<Schema>, z.input<Schema>>;
  }

  /**
   * Replaces every pipe with its input. A wrapper it does not rebuild is refused if it holds a pipe,
   * rather than passed through with the pipe inside.
   */
  private rebuild(schema: z.core.$ZodType): z.core.$ZodType {
    if (schema instanceof z.ZodPipe) {
      return this.rebuild(schema.in);
    }

    if (schema instanceof z.ZodObject) {
      if (schema.def.catchall !== undefined && this.containsPipe(schema.def.catchall)) {
        throw new UnsupportedWireSchemaError(schema._zod.def.type);
      }
      return schema.clone({
        ...schema.def,
        shape: this.rebuildShape(schema.shape),
      });
    }

    if (schema instanceof z.ZodArray) {
      return schema.clone({
        ...schema.def,
        element: this.rebuild(schema.element),
      });
    }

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

    if (this.containsPipe(schema)) {
      throw new UnsupportedWireSchemaError(schema._zod.def.type);
    }

    return schema;
  }

  private containsPipe(schema: z.core.$ZodType, seen = new Set<z.core.$ZodType>()): boolean {
    if (schema instanceof z.ZodPipe) return true;
    if (seen.has(schema)) return false;
    seen.add(schema);
    const def: Record<string, unknown> = { ...schema._zod.def };
    const resolved = schema instanceof z.ZodLazy ? [schema.unwrap()] : [];
    return wrapperDefinitionKeys
      .flatMap((key) => {
        const held = def[key];
        if (Array.isArray(held)) return held;
        return key === "shape" && typeof held === "object" && held !== null
          ? Object.values(held)
          : [held];
      })
      .concat(resolved)
      .some((child) => child instanceof z.core.$ZodType && this.containsPipe(child, seen));
  }

  private rebuildShape(shape: Record<string, z.core.$ZodType>): Record<string, z.core.$ZodType> {
    return Object.fromEntries(
      Object.entries(shape).map(([key, field]) => [key, this.rebuild(field)]),
    );
  }
}

export const wireInputSchemas: WireInputSchemas = new ZodWireInputSchemas();
