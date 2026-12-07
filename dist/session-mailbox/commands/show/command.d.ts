import { Command } from "commander";
import { z } from "zod";
import { type ArtifactFileKinds } from "../../artifact-file-kinds/artifact-file-kinds.js";
import { type ArtifactPublisher } from "../../artifact-publisher/artifact-publisher.js";
import { type HostSession } from "../../host-session/host-session.js";
import { type MailboxRoute } from "../../mailbox-route/mailbox-route.js";
declare const ShowCommandPropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    home: z.ZodDefault<z.ZodString>;
    hostSession: z.ZodDefault<z.ZodCustom<HostSession, HostSession>>;
    route: z.ZodDefault<z.ZodCustom<MailboxRoute, MailboxRoute>>;
    publisher: z.ZodDefault<z.ZodCustom<ArtifactPublisher, ArtifactPublisher>>;
    kinds: z.ZodDefault<z.ZodCustom<ArtifactFileKinds, ArtifactFileKinds>>;
}, z.core.$strip>;
export type ShowCommandProps = z.input<typeof ShowCommandPropsSchema>;
/**
 * `show` publishes a file as an `agent.artifact` through the session mailbox
 * when a session and a fresh reader lease exist and prints the artifact id;
 * otherwise it writes nothing and returns the file's path so the skill can
 * present it itself.
 */
export declare function createShowCommand(props?: ShowCommandProps): Command;
export {};
