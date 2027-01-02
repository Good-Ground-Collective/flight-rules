import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ManifestCliRouteCoverage } from "../../operations/cli-coverage.js";
import { operationInputShape, type OperationDescriptor } from "../../operations/operation-registry.js";
import { OperationEnvelopeSchema, ToolGroupSchema } from "../../operations/operation.schema.js";
import { DefaultPrOperations } from "../../operations/pr-operations.js";
import { toolGroupCatalog } from "../../operations/tool-group-catalog.js";
import { DefaultTrackerEntityOperations } from "../../operations/tracker-entity-operations.js";
import { pluginWithheldWrites } from "../../plugins/plugin-compiler/plugin-compiler.js";
import type { PullRequestHost } from "../../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../../shared/config.js";
import type { TaskTracker } from "../../tasks/task-tracker/task-tracker.js";
import { buildProgram } from "../cli.js";

/** The program and operations are only inspected, so the dependency getters never run. */
const unused = (): never => {
  throw new Error("not run");
};
const program = buildProgram(
  unused as () => TaskTracker,
  unused as () => Config,
  unused as () => PullRequestHost,
);

const commands = new Map<string, Command>(
  ManifestCliRouteCoverage.discover(program).map(({ path }) => [
    path.join(" "),
    path.reduce((parent, name) => parent.commands.find((child) => child.name() === name) as Command, program),
  ]),
);

const groupedIds = toolGroupCatalog.operationIds(ToolGroupSchema.options);
const tools: OperationDescriptor[] = [
  ...new DefaultTrackerEntityOperations({ getTracker: unused, cwd: process.cwd() }).operations(),
  ...new DefaultPrOperations({ getHost: unused, cwd: process.cwd() }).operations(),
].filter(({ id }) => groupedIds.has(id));

const routeOf = (tool: OperationDescriptor): string => tool.cli.path.join(" ");
const fieldsOf = (tool: OperationDescriptor): string[] =>
  operationInputShape.fieldsOf(tool.inputSchema).map(({ name }) => name);

/** Each option and argument of a command, as the document writes it and as a field in camel case. */
const parametersOf = (route: string): { written: string; camel: string }[] => {
  const command = commands.get(route) as Command;
  return [
    ...command.options.map((option) => ({ written: option.long ?? "", camel: option.attributeName() })),
    ...command.registeredArguments.map((argument) => ({
      written: `<${argument.name()}>`,
      camel: argument.name().replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()),
    })),
  ];
};

const document = readFileSync(join(import.meta.dirname, "..", "..", "..", "docs", "tool-route.md"), "utf8");

const spans = (text: string): string[] => [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? "");

const section = (heading: string): string =>
  document.split(/^## /m).find((part) => part.startsWith(`${heading}\n`)) ?? "";

const listed = (heading: string): string[] =>
  section(heading)
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .flatMap(spans);

const renames = section("Input")
  .split("\n")
  .filter((line) => line.startsWith("| `"))
  .flatMap((line) => {
    const [routes = [], written = [], field = []] = line.split("|").slice(1, 4).map(spans);
    return routes.map((route) => ({ route, written: written[0] ?? "", field: field[0] ?? "" }));
  });

/** The property names of a tool's result, across every shape the result can take. */
const resultNames = (schema: unknown): string[] => {
  const node = z
    .object({
      properties: z.record(z.string(), z.unknown()).default({}),
      anyOf: z.array(z.unknown()).default([]),
    })
    .parse(schema);
  return [...Object.keys(node.properties), ...node.anyOf.flatMap(resultNames)];
};

describe("the tool route document", () => {
  it("is checked against a tool for every operation in both groups", () => {
    expect(tools.map(({ id }) => id).toSorted()).toEqual([...groupedIds].toSorted());
  });

  it.each(tools.map((tool) => ({ id: tool.id, route: routeOf(tool) })))(
    "the id of $id is its command with hyphens",
    ({ id, route }) => {
      expect(commands.has(route)).toBe(true);
      expect(id).toBe(route.replaceAll(" ", "-"));
    },
  );

  it.each(tools.map((tool) => ({ route: routeOf(tool), fields: fieldsOf(tool) })))(
    "every option and argument of $route is a field in camel case or a renamed row",
    ({ route, fields }) => {
      const unexplained = parametersOf(route).filter(
        ({ written, camel }) =>
          !fields.includes(camel) && !renames.some((row) => row.route === route && row.written === written),
      );

      expect(unexplained).toEqual([]);
    },
  );

  it.each(renames)(
    "the row for $route $written names a real command, option and field, and is needed",
    ({ route, written, field }) => {
      const tool = tools.find((candidate) => routeOf(candidate) === route);
      expect(tool).toBeDefined();
      const fields = fieldsOf(tool as OperationDescriptor);
      const parameter = parametersOf(route).find((candidate) => candidate.written === written);

      expect(parameter).toBeDefined();
      expect(fields).toContain(field);
      expect(fields).not.toContain(parameter?.camel);
    },
  );

  it("has one row for each renamed option of a command", () => {
    const keys = renames.map(({ route, written }) => `${route} ${written}`);

    expect(keys).toEqual([...new Set(keys)]);
  });

  it("names every field that no option or argument gives", () => {
    const unreachable = tools.flatMap((tool) => {
      const route = routeOf(tool);
      const given = new Set([
        ...parametersOf(route).map(({ camel }) => camel),
        ...renames.filter((row) => row.route === route).map(({ field }) => field),
      ]);
      return fieldsOf(tool).filter((field) => !given.has(field));
    });

    expect(spans(section("Input"))).toEqual(expect.arrayContaining([...new Set(unreachable)]));
  });

  it("puts only tools, commands, options, fields and result names in code", () => {
    const routes = [...commands.keys()];
    const known = new Set([
      ...groupedIds,
      ...routes,
      ...routes.map((route) => `flight-rules ${route}`),
      ...routes.map((route) => route.split(" ")[0]),
      ...[program, ...commands.values()].flatMap((command) => command.options.map((option) => option.long)),
      ...tools.flatMap((tool) => parametersOf(routeOf(tool)).map(({ written }) => written)),
      ...tools.flatMap(fieldsOf),
      ...OperationEnvelopeSchema.options.flatMap((option) => [...Object.keys(option.shape), option.shape.status.value]),
      ...tools
        .flatMap((tool) => resultNames(z.toJSONSchema(tool.outputSchema, { unrepresentable: "any" })))
        .map((name) => `data.${name}`),
      "true",
      "false",
      "tools",
    ]);

    expect(spans(document).filter((span) => !known.has(span))).toEqual([]);
  });

  it("lists exactly the commands that have no tool in either group", () => {
    const grouped = new Set(tools.map(routeOf));
    const without = [...commands.keys()].filter((route) => !grouped.has(route));

    expect(listed("Commands with no tool").toSorted()).toEqual(without.toSorted());
  });

  it("lists exactly the writes the plugin withholds", () => {
    expect(listed("Tools the plugin withholds").toSorted()).toEqual([...pluginWithheldWrites].toSorted());
  });
});
