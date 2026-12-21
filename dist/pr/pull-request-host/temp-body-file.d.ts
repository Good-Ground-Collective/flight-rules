/** Lends a body to gh as a temporary markdown file, so large bodies never pass through argv. */
export declare class TempBodyFile {
    /** Writes `body` to a temporary file, hands its path to `run`, and removes the file whether `run` resolves or throws. */
    with<T>(body: string, run: (bodyFile: string) => Promise<T>): Promise<T>;
}
