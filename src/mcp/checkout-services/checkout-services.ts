import { existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { DocCharterCatalog } from "../../bundled-docs/charter-catalog/charter-catalog.js";
import { GitRepositoryPaths } from "../../bundled-docs/charter-catalog/repository-paths.js";
import { DefaultFlightRules } from "../../flight-rules/flight-rules.js";
import { DocOperation } from "../../operations/doc-operation.js";
import { DefaultIdentityOperations } from "../../operations/identity-operations.js";
import { DefaultLocalDiscoveryOperations } from "../../operations/local-discovery-operations.js";
import {
  LaunchOperationAccessPolicy,
  MapOperationRegistry,
  type OperationDescriptor,
  type OperationRegistry,
  type OperationSummary,
} from "../../operations/operation-registry.js";
import { DefaultPrOperations } from "../../operations/pr-operations.js";
import { DefaultRepositoryOperations } from "../../operations/repository-operations.js";
import { QaInstructionsFinder, type QaFileSystem } from "../../tasks/qa-instructions/qa-instructions.js";
import { TrackerTicketLifecycleAdvancer } from "../../tasks/ticket-lifecycle/ticket-lifecycle-advancer.js";
import { LaunchCheckoutChangedError, UnsafeQaInstructionsPathError } from "./checkout-services-errors.js";
import { CheckoutServicesPropsSchema } from "./checkout-services.schema.js";
import { LaunchBoundQaFileSystem } from "./launch-bound-qa-file-system.js";

export interface CheckoutServices {
  /** Every operation the checkout has, whether or not launch allows it. */
  list(): OperationSummary[];
  /** The operations launch allows. */
  admitted(): OperationSummary[];
  descriptor(id: string): OperationDescriptor;
  /** Rejects when the checkout's folder was moved or replaced, or the input reads outside it. */
  invoke(id: string, input: unknown): ReturnType<OperationRegistry["invoke"]>;
}

interface BuiltServices {
  registry: Required<OperationRegistry>;
  descriptors: OperationDescriptor[];
}

/**
 * Serves one checkout's operations under the access policy from launch, bound to the directory found at
 * its path on creation. Services are built on first use.
 */
export class LaunchBoundCheckoutServices implements CheckoutServices {
  private readonly props: z.infer<typeof CheckoutServicesPropsSchema>;
  private readonly cwd: string;
  private readonly device: number;
  private readonly inode: number;
  private readonly qaFileSystem: QaFileSystem;
  private built: BuiltServices | undefined;

  constructor(props: z.input<typeof CheckoutServicesPropsSchema>) {
    this.props = CheckoutServicesPropsSchema.parse(props);
    this.cwd = realpathSync(this.props.cwd);
    const directory = statSync(this.cwd);
    this.device = directory.dev;
    this.inode = directory.ino;
    this.qaFileSystem = new LaunchBoundQaFileSystem({ root: this.cwd });
  }

  list(): OperationSummary[] {
    return this.services().registry.list();
  }

  admitted(): OperationSummary[] {
    return this.services().registry.admitted();
  }

  descriptor(id: string): OperationDescriptor {
    const descriptor = this.services().descriptors.find((operation) => operation.id === id);
    if (descriptor === undefined) throw new Error(`Operation descriptor disappeared: ${id}`);
    return descriptor;
  }

  async invoke(id: string, input: unknown): ReturnType<OperationRegistry["invoke"]> {
    this.requireOriginalCheckout();
    this.validateLocalPaths(id, input);
    return this.services().registry.invoke(id, input);
  }

  private services(): BuiltServices {
    if (this.built !== undefined) return this.built;

    const core = new DefaultFlightRules({
      cwd: this.cwd,
      env: this.props.env,
      configWritePolicy: { scopes: this.props.allowedConfigScopes, roots: [this.cwd] },
    });
    const descriptors = this.operations(core);
    const registry = new MapOperationRegistry({
      operations: descriptors,
      policy: new LaunchOperationAccessPolicy({
        allowedOperationIds: this.props.allowedOperationIds,
        allowedEffects: this.props.allowedEffects,
      }),
    });

    this.built = { registry, descriptors };
    return this.built;
  }

  private operations(core: DefaultFlightRules): OperationDescriptor[] {
    const cwd = this.cwd;
    const doc = new DocOperation({ getResolver: () => core.docs() });
    const local = new DefaultLocalDiscoveryOperations({
      cwd,
      getConfig: () => core.config(),
      getConfigStore: () => core.configStore(),
      getCharters: () => new DocCharterCatalog({ docs: core.docs() }),
      getRepositoryPaths: () => new GitRepositoryPaths({ cwd }),
      getEvidence: () => core.evidence(),
      getReadiness: () => core.readiness(),
      getProbe: () => core.probe(),
      getTracker: () => core.tracker(),
      getConfigPath: () => core.configPath(),
      getTicketShapes: () => core.ticketShapes(),
      getFieldCheck: () => core.mappingFieldCheck(),
      getQaFinder: () => new QaInstructionsFinder({ fs: this.qaFileSystem }),
    });

    return [
      doc,
      ...local.operations(),
      ...core.trackerEntityOperations().operations(),
      ...new DefaultRepositoryOperations({ getCloneLocator: () => core.cloneLocator() }).operations(),
      ...new DefaultIdentityOperations({
        getIdentity: () => core.identity(),
        cwd,
        env: this.props.env,
      }).operations(),
      ...new DefaultPrOperations({
        cwd,
        getHost: () => core.prHost(),
        getMergeCoAuthor: () => core.mergeCoAuthor(),
        getAdvancer: () => TrackerTicketLifecycleAdvancer.fromConfig(core.tracker(), core.config()),
      }).operations(),
      ...core
        .gitConfigOperations({ scopes: this.props.allowedConfigScopes, roots: [cwd] })
        .operations(),
      ...core
        .reviewOperations({
          cwd,
          trustedRef: this.props.trustedRef,
          owners: this.props.owners,
          requireMapping: this.props.requireMapping,
        })
        .operations(),
    ];
  }

  /** Pathnames can be reused after a rename; the launch grant belongs to the original directory. */
  private requireOriginalCheckout(): void {
    const directory = existsSync(this.cwd) ? statSync(this.cwd) : undefined;
    if (
      directory === undefined ||
      realpathSync(this.cwd) !== this.cwd ||
      directory.dev !== this.device ||
      directory.ino !== this.inode
    ) {
      throw new LaunchCheckoutChangedError(
        `The launch checkout was moved or replaced: ${this.cwd}`,
      );
    }
  }

  private validateLocalPaths(id: string, input: unknown): void {
    if (id !== "qa-instructions") return;
    const parsedInput = z.object({ from: z.string().optional() }).safeParse(input);
    if (!parsedInput.success) return;
    const from = parsedInput.data.from;
    if (typeof from !== "string") return;

    const candidate = isAbsolute(from) ? from : resolve(this.cwd, from);
    if (!existsSync(candidate)) throw new Error(`QA instructions path does not exist: ${from}`);
    const realPath = realpathSync(candidate);
    const relativePath = relative(this.cwd, realPath);
    if (relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
      throw new UnsafeQaInstructionsPathError(
        `QA instructions path escapes the launch checkout: ${from}`,
      );
    }
  }
}
