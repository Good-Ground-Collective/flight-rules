import { describe, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import type { JiraTrackerConfig } from "../jira-interfaces.js";
import type { JiraTaskTrackerPropsSchema } from "../jira-task-tracker-props.schema.js";

/**
 * Guards the hand-written {@link JiraTrackerConfig} against drifting from the schema that parses it,
 * comparing each key's optionality and value type. Zod adds `| undefined` to optional keys, so that
 * is ignored there.
 */
type PropertyContracts<T> = {
  [K in keyof T]-?: Pick<T, K> extends Required<Pick<T, K>>
    ? ["required", T[K]]
    : ["optional", Exclude<T[K], undefined>];
};

describe("JiraTaskTrackerPropsSchema", () => {
  it("accepts exactly what JiraTrackerConfig declares", () => {
    expectTypeOf<
      PropertyContracts<z.infer<typeof JiraTaskTrackerPropsSchema>>
    >().toEqualTypeOf<PropertyContracts<JiraTrackerConfig>>();
  });
});
