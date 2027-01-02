import type { LoginRenewals } from "./login-renewals.js";
export declare class InProcessLoginRenewals implements LoginRenewals {
    private readonly underway;
    track<T>(renewal: Promise<T>): Promise<T>;
    finish(): Promise<void>;
}
export declare const loginRenewals: LoginRenewals;
