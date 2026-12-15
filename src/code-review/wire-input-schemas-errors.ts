export class UnsupportedWireSchemaError extends Error {
  override name = "UnsupportedWireSchemaError";

  constructor(type: string) {
    super(
      `Cannot read the wire input of this ${type} schema: it holds a pipe that rebuild() does not handle`,
    );
  }
}
