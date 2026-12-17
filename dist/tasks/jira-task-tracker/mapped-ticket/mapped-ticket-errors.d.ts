import type { RequiredField } from "./create-field-requirements.js";
export interface ReadOnlySectionProblem {
    section: string;
    fields: string[];
    reason: string;
}
/** Thrown before any write when an edit or a new ticket changes a mapped section that flight-rules can read but not write. */
export declare class ReadOnlyMappedSectionError extends Error {
    readonly sections: ReadOnlySectionProblem[];
    constructor(props: {
        sections: ReadOnlySectionProblem[];
    });
}
/** Thrown before a ticket is created when its project requires fields the ticket shape mapping cannot fill from the body. */
export declare class UnwritableRequiredFieldError extends Error {
    readonly fields: RequiredField[];
    /** `typedFieldIds` names the required fields of a type flight-rules cannot write, mapped or not, so no section can fill them. */
    constructor(props: {
        project: string;
        issueType: string;
        fields: RequiredField[];
        typedFieldIds: ReadonlySet<string>;
    });
}
export interface EmptyRequiredSection {
    id: string;
    name: string;
    section: string;
}
/** Thrown before a ticket is created when Jira requires a field that a mapped section writes and the body leaves that section missing or empty. */
export declare class EmptyRequiredSectionError extends Error {
    readonly fields: EmptyRequiredSection[];
    constructor(props: {
        project: string;
        issueType: string;
        fields: EmptyRequiredSection[];
    });
}
