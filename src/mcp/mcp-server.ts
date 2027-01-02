import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { OperationSummary } from "../operations/operation-registry.js";
import { CliOperationRoutes } from "../operations/operation-routes/operation-routes.js";
import { ToolGroupSchema } from "../operations/operation.schema.js";
import { toolGroupCatalog } from "../operations/tool-group-catalog.js";
import { appVersion } from "../version.js";
import { serverInstructions } from "./server-instructions.js";
import { BlanketWriteGrantError, UnofferedOperationError } from "./tool-group-errors.js";
import { LaunchBoundCheckoutServices, type CheckoutServices } from "./checkout-services/checkout-services.js";
import { CheckoutServicesPropsSchema } from "./checkout-services/checkout-services.schema.js";
import {
  FileInstructionCatalog,
  type InstructionCatalog,
} from "../sdk/instruction-catalog-core.js";

const McpLaunchPropsSchema = CheckoutServicesPropsSchema.extend({
  toolGroups: z.array(ToolGroupSchema).min(1).optional(),
});

export type McpLaunchProps = z.input<typeof McpLaunchPropsSchema>;

const resourceId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export interface McpProtocolServerFactory {
  createProtocolServer(): McpServer;
}

/** Serves shared operations using the original launch directory across protocol negotiations. */
export class FlightRulesMcpServer implements McpProtocolServerFactory {
  private readonly props: z.infer<typeof McpLaunchPropsSchema>;
  private readonly launchCheckout: CheckoutServices;
  private instructions: InstructionCatalog | undefined;

  constructor(props: McpLaunchProps) {
    this.props = McpLaunchPropsSchema.parse(props);
    this.requireGrantsWithinToolGroups();
    this.launchCheckout = new LaunchBoundCheckoutServices(
      CheckoutServicesPropsSchema.strip().parse(this.props),
    );
  }

  createProtocolServer(): McpServer {
    this.instructions ??= new FileInstructionCatalog({
      moduleUrl: import.meta.url,
      env: this.props.env,
    });
    const instructions = this.instructions;
    const server = new McpServer(
      { name: "flight-rules", version: appVersion },
      { instructions: serverInstructions.compose(this.props.toolGroups) },
    );

    const offered = new CliOperationRoutes({ operations: this.offeredOperations() });
    for (const { operation, command } of offered.commandPerOperation()) {
      const inputSchema = this.launchCheckout.inputSchema(operation.id);
      if (!(inputSchema instanceof z.ZodObject)) {
        throw new Error(`MCP operation input must be an object schema: ${operation.id}`);
      }
      server.registerTool(
        operation.id,
        {
          description: `${operation.description} Same as the \`${command}\` command.`,
          inputSchema,
          annotations: {
            readOnlyHint: !operation.effects.includes("write"),
            destructiveHint: this.isDestructive(operation),
            openWorldHint: operation.effects.includes("network"),
          },
        },
        async (input) => {
          try {
            const envelope = await this.launchCheckout.invoke(operation.id, input);
            const result = {
              status: envelope.status,
              ...("data" in envelope ? { data: envelope.data } : {}),
              ...(envelope.status !== "success" ? { error: envelope.error } : {}),
            };
            return {
              content: [{ type: "text" as const, text: JSON.stringify(result) }],
              structuredContent: result,
              ...(envelope.status === "error" ? { isError: true } : {}),
            };
          } catch (error) {
            const result = {
              status: "error",
              error: {
                name: error instanceof Error ? error.name : "Error",
                message: error instanceof Error ? error.message : String(error),
              },
            };
            return {
              content: [{ type: "text" as const, text: JSON.stringify(result) }],
              structuredContent: result,
              isError: true,
            };
          }
        },
      );
    }

    if (this.props.toolGroups === undefined) this.registerInstructionResources(server, instructions);

    return server;
  }

  private isDestructive(operation: OperationSummary): boolean {
    if (this.props.toolGroups === undefined) return operation.effects.includes("write");
    return toolGroupCatalog.isDestructive(operation.id);
  }

  private requireGrantsWithinToolGroups(): void {
    const { allowedEffects, allowedOperationIds, toolGroups } = this.props;
    if (toolGroups === undefined) return;
    if (allowedEffects.includes("write")) throw new BlanketWriteGrantError();

    const offered = toolGroupCatalog.operationIds(toolGroups);
    const unoffered = allowedOperationIds.filter((id) => !offered.has(id));
    if (unoffered.length > 0)
      throw new UnofferedOperationError({ operationIds: unoffered, groups: toolGroups });
  }

  /** With tool groups chosen, only what the launch will run is listed. */
  private offeredOperations(): OperationSummary[] {
    const { toolGroups } = this.props;
    if (toolGroups === undefined) return this.launchCheckout.list();

    const grouped = toolGroupCatalog.operationIds(toolGroups);
    return this.launchCheckout.admitted().filter(({ id }) => grouped.has(id));
  }

  /** The plugin ships its own skills and agents, so a server limited to tool groups omits these. */
  private registerInstructionResources(server: McpServer, instructions: InstructionCatalog): void {
    for (const skill of instructions.listSkills()) {
      const instruction = instructions.loadSkill(resourceId.parse(skill));
      const uri = `flight-rules://skills/${instruction.name}`;
      server.registerResource(
        `skill-${instruction.name}`,
        uri,
        {
          title: instruction.name,
          description: `Canonical instructions for the ${instruction.name} skill. Reading this resource does not execute the skill.`,
          mimeType: "text/markdown",
        },
        async (requestedUri) => ({
          contents: [
            { uri: requestedUri.href, mimeType: "text/markdown", text: instruction.contents },
          ],
        }),
      );
    }

    for (const name of instructions.listAgents()) {
      const agent = instructions.loadAgent(resourceId.parse(name));
      const uri = `flight-rules://agents/${agent.frontmatter.name}`;
      server.registerResource(
        `agent-${agent.frontmatter.name}`,
        uri,
        {
          title: agent.frontmatter.name,
          description: `Canonical named-agent instructions for ${agent.frontmatter.name}. Reading this resource does not dispatch the agent.`,
          mimeType: "text/markdown",
        },
        async (requestedUri) => ({
          contents: [{ uri: requestedUri.href, mimeType: "text/markdown", text: agent.body }],
        }),
      );
    }
  }
}

export { McpLaunchPropsSchema };
