import type { z } from "zod";
import { operationInputShape, type OperationSummary } from "../operation-registry.js";
import { OperationRoutesPropsSchema } from "./operation-routes.schema.js";

/** One way to write an operation as a command: its own route or one of its aliases. */
export interface OperationRoute {
  words: string[];
  command: string;
  operationId: string;
  shape: string;
}

export interface OperationCommand {
  operation: OperationSummary;
  command: string;
}

export interface OperationRoutes {
  list(): OperationRoute[];
  commandPerOperation(): OperationCommand[];
}

/** Names the `flight-rules` commands that do the same work as a set of operations. */
export class CliOperationRoutes implements OperationRoutes {
  private readonly operations: OperationSummary[];

  constructor(props: z.input<typeof OperationRoutesPropsSchema>) {
    this.operations = OperationRoutesPropsSchema.parse(props).operations;
  }

  /** Aliases included, longest route first, so the first match of a command line is the most specific one. */
  list(): OperationRoute[] {
    return this.operations
      .flatMap(({ id, cli, input }) =>
        [cli.path, ...cli.aliases.map((alias) => [...cli.path.slice(0, -1), alias])].map((words) => ({
          words,
          command: this.commandText(words),
          operationId: id,
          shape: input === undefined || input.length === 0 ? "" : operationInputShape.render(input),
        })),
      )
      .sort((left, right) => right.words.length - left.words.length);
  }

  /** Each operation in the order given, with the command of its own route. */
  commandPerOperation(): OperationCommand[] {
    return this.operations.map((operation) => ({
      operation,
      command: this.commandText(operation.cli.path),
    }));
  }

  private commandText(words: readonly string[]): string {
    return `flight-rules ${words.join(" ")}`;
  }
}
