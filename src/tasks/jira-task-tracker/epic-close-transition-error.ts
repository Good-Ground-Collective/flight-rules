import { z } from "zod";

const EpicCloseTransitionErrorPropsSchema = z.object({
  epicId: z.string(),
  doneTransitions: z.number().int().min(0),
  available: z.array(z.string()),
});

export type EpicCloseTransitionErrorProps = z.infer<typeof EpicCloseTransitionErrorPropsSchema>;

/** Thrown when an epic has no single transition into a done status category. */
export class EpicCloseTransitionError extends Error {
  readonly epicId: string;
  readonly doneTransitions: number;
  readonly available: string[];

  constructor(props: EpicCloseTransitionErrorProps) {
    const { epicId, doneTransitions, available } = EpicCloseTransitionErrorPropsSchema.parse(props);
    super(
      `${epicId} needs exactly one transition to a done status to be closed, found ${doneTransitions} (available: ${available.join(", ")})`,
    );
    this.name = "EpicCloseTransitionError";
    this.epicId = epicId;
    this.doneTransitions = doneTransitions;
    this.available = available;
  }
}
