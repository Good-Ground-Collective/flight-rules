/** The `flight-rules@<marketplace>` key a host files this plugin under. */
export interface PluginKey {
  readonly id: string;
  /** The key from the official marketplace when listed, otherwise the first of this plugin's keys in order. */
  choose(keys: string[]): string | undefined;
}

export class FlightRulesPluginKey implements PluginKey {
  readonly id = "flight-rules@flight-rules";
  private readonly pattern = /^flight-rules(@.+)?$/;

  choose(keys: string[]): string | undefined {
    const own = keys.filter((key) => this.pattern.test(key));
    return own.includes(this.id) ? this.id : own.sort()[0];
  }
}

export const flightRulesPluginKey: PluginKey = new FlightRulesPluginKey();
