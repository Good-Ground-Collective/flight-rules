/** The `flight-rules@<marketplace>` key a host files this plugin under. */
export interface PluginKey {
    readonly id: string;
    /** The key from the official marketplace when listed, otherwise the first of this plugin's keys in order. */
    choose(keys: string[]): string | undefined;
}
export declare class FlightRulesPluginKey implements PluginKey {
    readonly id = "flight-rules@flight-rules";
    private readonly pattern;
    choose(keys: string[]): string | undefined;
}
export declare const flightRulesPluginKey: PluginKey;
