import { isAbsolute, resolve } from "node:path";
import type { ShellSegment } from "./shell-segment.js";

/** Follows `cd` and `pushd` through a shell line so a later command's working directory can be known. */
export class ShellDirectory {
  /**
   * The directory after `segment` when it is a `cd` or `pushd`, wrapped so an
   * unknown directory (`cd -`, a home path, an unresolved variable, or a move
   * from an unknown directory) reads as `{ dir: undefined }`; undefined when
   * the segment is neither.
   */
  static after(segment: ShellSegment, dir: string | undefined): { dir: string | undefined } | undefined {
    const [program, target] = segment.tokens;
    if (program !== "cd" && program !== "pushd") return undefined;
    if (target === undefined || segment.unresolved[1] === true || target === "-" || target.startsWith("~")) return { dir: undefined };
    if (isAbsolute(target)) return { dir: target };
    return { dir: dir === undefined ? undefined : resolve(dir, target) };
  }
}
