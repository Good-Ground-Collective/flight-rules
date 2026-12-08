import type { BodyFormat } from '../body-sections/body-sections.js';
export interface BodyProblem {
    section: string;
    message: string;
}
export interface BodyValidation {
    format: BodyFormat;
    ok: boolean;
    problems: BodyProblem[];
}
export interface BodyValidationGuard {
    validate(body: string, format: BodyFormat): BodyValidation;
    assertValid(body: string, opts: {
        format: BodyFormat;
        skipBodyValidation?: boolean | undefined;
    }): void;
}
/**
 * Judges a tracker body against its format through the standards package's
 * parsers and validators, so the rules are the published schemas and never a
 * copy of them. `validate` never throws: a body that predates the formats comes
 * back `ok: false` with the sections it lacks. `assertValid` is the write-side
 * gate, which rejects naming each failing section, next to the portable-context
 * guard (docs/layered-body-format.md, "Validation").
 */
export declare class StandardsBodyValidationGuard implements BodyValidationGuard {
    private readonly detailsMask;
    validate(body: string, format: BodyFormat): BodyValidation;
    assertValid(body: string, opts: {
        format: BodyFormat;
        skipBodyValidation?: boolean | undefined;
    }): void;
}
export declare const bodyValidationGuard: BodyValidationGuard;
