import { type WatchedLockFileProps } from "./watched-lock-file.schema.js";
/**
 * One waiter's view of a lock or guard file, judging whether whoever made it is gone. A live
 * holder keeps changing the file's time, so a file is abandoned only after it has been seen to
 * stay the same on the monotonic clock: the file's date alone is wrong when the wall clock jumps.
 * A date far from now, in either direction, only shortens how long it is watched.
 *
 * The monotonic clock can run while the machine sleeps, when neither waiter nor holder does. So a
 * gap between two looks longer than half of `confirmMs` starts the watch again, which gives a live
 * holder time to refresh.
 */
export declare class WatchedLockFile {
    private readonly path;
    private readonly confirmMs;
    private readonly staleMs;
    private seen;
    constructor(props: WatchedLockFileProps);
    /**
     * Looks at the file. The mark tells this file, as it is now, from any other, and `abandoned`
     * says whether its maker is taken to be gone. `undefined` when there is no file.
     */
    observe(): {
        mark: string;
        abandoned: boolean;
    } | undefined;
    /**
     * The numbered guard under which this file, as marked, may be broken. The mark is hashed because
     * it holds whatever text the file does.
     */
    breakGuardPath(mark: string, turn: number): string;
    /** Removes the file only while it is still as marked, and says whether it did. */
    removeIfStill(mark: string): boolean;
    private look;
}
