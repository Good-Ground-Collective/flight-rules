import {
  OptionalNitpickBundleSchema,
  OptionalNitpickEntrySchema,
  OptionalNitpicks,
} from "./optional-nitpicks.js";
import type { OptionalNitpickBundle, OptionalNitpickEntry } from "./optional-nitpicks.js";

/** @deprecated Use `OptionalNitpickEntrySchema`; removed in the next major release. */
export const FollowUpEntrySchema = OptionalNitpickEntrySchema;
/** @deprecated Use `OptionalNitpickBundleSchema`; removed in the next major release. */
export const FollowUpBundleSchema = OptionalNitpickBundleSchema;
/** @deprecated Use `OptionalNitpickEntry`; removed in the next major release. */
export type FollowUpEntry = OptionalNitpickEntry;
/** @deprecated Use `OptionalNitpickBundle`; removed in the next major release. */
export type FollowUpBundle = OptionalNitpickBundle;
/** @deprecated Use `OptionalNitpicks`; removed in the next major release. */
export class FollowUpBundles extends OptionalNitpicks {}
