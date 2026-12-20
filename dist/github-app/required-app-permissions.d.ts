/** An installation permission the app needs, by the name GitHub reports it under, with the lowest level that suffices. */
export interface RequiredAppPermission {
    permission: string;
    level: "read" | "write";
}
/** The installation permissions the app needs, in the order they are reported. */
export declare const requiredAppPermissions: readonly RequiredAppPermission[];
