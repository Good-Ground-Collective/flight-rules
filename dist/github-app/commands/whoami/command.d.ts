import { Command } from "commander";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
/** `whoami` prints the login, kind and id the next command would act as. */
export declare function createWhoamiCommand(registry: OperationRegistry): Command;
