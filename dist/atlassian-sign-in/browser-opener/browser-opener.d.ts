/** Shows an address in the person's own browser, where there is one to show it in. */
export interface BrowserOpener {
    /** False when there was nothing to start. True does not promise that a browser appeared. */
    open(address: string): boolean;
}
