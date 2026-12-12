import type { CloneLocation } from './clone-locator.schema.js';
/** Finds the local main checkout of a repository, by `owner/repo`. */
export interface CloneLocator {
    locate(repository: string): Promise<CloneLocation>;
}
