import type { RequiredField } from "./create-field-requirements.js";

export interface ReadOnlySectionProblem {
  section: string;
  fields: string[];
  reason: string;
}

/** Thrown before any write when an edit or a new ticket changes a mapped section that flight-rules can read but not write. */
export class ReadOnlyMappedSectionError extends Error {
  readonly sections: ReadOnlySectionProblem[];

  constructor(props: { sections: ReadOnlySectionProblem[] }) {
    const { sections } = props;
    super(
      sections
        .map(
          (problem) =>
            `Cannot change section "${problem.section}": ${problem.reason}. Its fields: ${problem.fields.join(", ")}. Change them in Jira, or leave the section as ticket get shows it.`,
        )
        .join(" "),
    );
    this.name = "ReadOnlyMappedSectionError";
    this.sections = sections;
  }
}

/** Thrown before a ticket is created when its project requires fields the ticket shape mapping cannot fill from the body. */
export class UnwritableRequiredFieldError extends Error {
  readonly fields: RequiredField[];

  constructor(props: { project: string; issueType: string; fields: RequiredField[] }) {
    super(
      `Jira requires ${props.fields.map((field) => `"${field.name}" (${field.id})`).join(", ")} to create a ${props.issueType} in ${props.project}, ` +
        "and the ticket shape mapping has no section that writes it. Create the ticket in Jira, or map a text section to that field.",
    );
    this.name = "UnwritableRequiredFieldError";
    this.fields = props.fields;
  }
}

export interface EmptyRequiredSection {
  id: string;
  name: string;
  section: string;
}

/** Thrown before a ticket is created when Jira requires a field that a mapped section writes and the body leaves that section missing or empty. */
export class EmptyRequiredSectionError extends Error {
  readonly fields: EmptyRequiredSection[];

  constructor(props: { project: string; issueType: string; fields: EmptyRequiredSection[] }) {
    super(
      `Jira requires ${props.fields.map((field) => `"${field.name}" (${field.id})`).join(", ")} to create a ${props.issueType} in ${props.project}. ` +
        props.fields.map((field) => `The ticket shape mapping writes it from the "${field.section}" section, so the body must fill that section.`).join(" "),
    );
    this.name = "EmptyRequiredSectionError";
    this.fields = props.fields;
  }
}
