/** Shows an address in the person's own browser, where there is one to show it in. */
export interface BrowserOpener {
  /** False when nothing was started, so the person has to open the address themselves. */
  open(address: string): boolean;
}
