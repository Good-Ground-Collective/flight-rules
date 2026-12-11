import { z } from "zod";
import type { CloneLocator } from "../git/clone-locator/clone-locator.js";
import { CloneLocationSchema } from "../git/clone-locator/clone-locator.schema.js";
import { RepositorySlugSchema } from "../git/clone-locator/repository-slug.schema.js";
import type { OperationDescriptor } from "./operation-registry.js";

const RepositoryLocateInputSchema = z.object({ repository: RepositorySlugSchema }).strict();
const PropsSchema = z.object({
  getCloneLocator: z.custom<() => CloneLocator>((value) => typeof value === "function"),
});

export interface RepositoryOperations {
  operations(): OperationDescriptor[];
}

/** Operations over the repositories a developer has cloned locally. */
export class DefaultRepositoryOperations implements RepositoryOperations {
  private readonly props: z.output<typeof PropsSchema>;

  constructor(props: z.input<typeof PropsSchema>) {
    this.props = PropsSchema.parse(props);
  }

  operations(): OperationDescriptor[] {
    const locate: OperationDescriptor<z.infer<typeof RepositoryLocateInputSchema>, z.infer<typeof CloneLocationSchema>> = {
      id: "repository-locate",
      description:
        "Find the local main checkout of an owner/repo: found, missing, or ambiguous with the matching paths.",
      effects: ["read"],
      cli: { path: ["repository", "locate"], aliases: [] },
      inputSchema: RepositoryLocateInputSchema,
      outputSchema: CloneLocationSchema,
      handler: (input) => this.props.getCloneLocator().locate(input.repository),
    };
    return [locate];
  }
}
