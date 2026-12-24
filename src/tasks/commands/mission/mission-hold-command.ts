import { Argument, type Command } from "commander";
import { z } from "zod";
import { missionHeldSchema, type MissionHeld } from "@good-ground-collective/agentic-communication-standards";
import { MissionScopeSchema, type MissionScope } from "../../../hooks/mission-marker/mission-marker.schema.js";
import { MissionRunError } from "../../mission-run/mission-run-error.js";
import { MissionRunStore } from "../../mission-run/mission-run-store.js";
import type { MissionRun, MissionRunKey } from "../../mission-run/mission-run.schema.js";

const HolderLoginSchema = missionHeldSchema.shape.by.unwrap().regex(/^\S+$/);

const MissionHoldCommandPropsSchema = z.object({
  runs: z.instanceof(MissionRunStore),
  runKey: z.custom<(scope: MissionScope, id: string) => MissionRunKey>((value) => typeof value === "function"),
  missionId: z.custom<(id: string) => string>((value) => typeof value === "function"),
  storedRun: z.custom<(key: MissionRunKey) => MissionRun>((value) => typeof value === "function").describe("Reads the run, failing when no go-ahead is stored"),
  timestamp: z.custom<() => string>((value) => typeof value === "function"),
});
export type MissionHoldCommandProps = z.input<typeof MissionHoldCommandPropsSchema>;

/** The `mission hold|unhold` commands: they pause a mission's stored run and lift the pause. */
export class MissionHoldCommand {
  private readonly props: z.output<typeof MissionHoldCommandPropsSchema>;

  constructor(props: MissionHoldCommandProps) {
    this.props = MissionHoldCommandPropsSchema.parse(props);
  }

  /** Adds `hold` and `unhold` to the `mission` command. */
  attach(mission: Command): void {
    const { runKey, missionId, storedRun, timestamp } = this.props;

    mission
      .command("hold")
      .description("pause the mission: running ticket work may finish, nothing new starts, and the session may end its turn; holding a held run keeps the first hold")
      .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
      .argument("<id>", "the epic or initiative id")
      .option("--by <login>", "the login that is holding the mission")
      .exitOverride()
      .action((scope: MissionScope, id: string, opts: { by?: string }) => {
        const key = runKey(scope, missionId(id));
        const by = this.holderLogin(opts.by);
        const existing = storedRun(key).held;

        const held = existing ?? { at: timestamp(), by };
        if (!existing) this.saveHeld(key, held);
        process.stdout.write(JSON.stringify({ mission: "held", scope, id: key.id, held }) + "\n");
      });

    mission
      .command("unhold")
      .description("lift the mission's hold, so the session that runs it can carry on")
      .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
      .argument("<id>", "the epic or initiative id")
      .exitOverride()
      .action((scope: MissionScope, id: string) => {
        const key = runKey(scope, missionId(id));
        const wasHeld = Boolean(storedRun(key).held);

        if (wasHeld) this.saveHeld(key, null);
        process.stdout.write(JSON.stringify({ mission: wasHeld ? "unheld" : "not held", scope, id: key.id }) + "\n");
      });
  }

  private holderLogin(login: string | undefined): string | null {
    if (login === undefined) return null;
    const parsed = HolderLoginSchema.safeParse(login.trim());
    if (!parsed.success) throw new MissionRunError(`invalid --by login "${login}"`);
    return parsed.data;
  }

  /**
   * The hold is written from outside the session that runs the mission, whose own writes can
   * overwrite it, so the run is read back and written once more if the change did not persist,
   * and the command fails if the change is still missing.
   */
  private saveHeld(key: MissionRunKey, held: MissionHeld | null): void {
    const { runs, storedRun } = this.props;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      runs.write({ ...storedRun(key), held });
      if ((storedRun(key).held?.at ?? null) === (held?.at ?? null)) return;
    }

    throw new MissionRunError(`the ${held ? "hold" : "unhold"} of ${key.scope} ${key.id} did not persist: another write of the run replaced it, so run the command again`);
  }
}
