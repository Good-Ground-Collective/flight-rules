import type { z } from "zod";
import { OperationRoutesPropsSchema } from "./operation-routes.schema.js";
import type { OperationCommand, OperationRoute } from "./operation-routes.types.js";
export interface OperationRoutes {
    list(): OperationRoute[];
    commandPerOperation(): OperationCommand[];
}
/** Names the `flight-rules` commands that do the same work as a set of operations. */
export declare class CliOperationRoutes implements OperationRoutes {
    private readonly operations;
    constructor(props: z.input<typeof OperationRoutesPropsSchema>);
    /** Aliases included, longest route first, so the first match of a command line is the most specific one. */
    list(): OperationRoute[];
    /** Each operation in the order given, with the command of its own route. */
    commandPerOperation(): OperationCommand[];
    private commandText;
}
