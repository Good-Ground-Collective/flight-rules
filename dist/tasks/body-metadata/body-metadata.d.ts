import { type EntityMetadata } from '../task-tracker/task-tracker.js';
export declare class BodyMetadataService {
    parse(body: string): EntityMetadata;
    /** The LLM Context block's values as stored, for write checks that must see what a read would drop. */
    readBlock(body: string): Record<string, unknown>;
    splice(body: string, patch: Partial<EntityMetadata>): string;
}
