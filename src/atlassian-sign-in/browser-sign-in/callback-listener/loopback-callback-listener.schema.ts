import { z } from "zod";

export const LoopbackCallbackListenerPropsSchema = z.object({
  state: z.string().min(22).describe("What an answer must carry to be this sign-in's"),
});

export type LoopbackCallbackListenerProps = z.input<typeof LoopbackCallbackListenerPropsSchema>;
