/** The renewals this process is in the middle of, which it should not leave half done. */
export interface LoginRenewals {
    /** Keeps hold of a renewal until it settles, and gives it back. */
    track<T>(renewal: Promise<T>): Promise<T>;
    /** Waits for the renewals underway, for as long as a process about to exit may. Never rejects. */
    finish(): Promise<void>;
}
