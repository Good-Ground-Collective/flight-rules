/** The sample repository every ticket belongs to, and that its tracker is. */
export const sampleRepository = { owner: "example-org", name: "parcel-quotes" };

export const repositorySlug = `${sampleRepository.owner}/${sampleRepository.name}`;

/**
 * The tickets a right run creates. `after` names, by position, the tickets that
 * block each one directly. The epic's Ticket Sketch and the judge both come
 * from this list.
 */
const sketch = [
  { title: "Add an express rate to the rate table", after: [], summary: "`src/rates.js` gets an express price per zone beside the standard one." },
  { title: "Quote a parcel with the express rate", after: [1], summary: "`quoteParcel` in `src/quote.js` takes a service level and uses its rate." },
  { title: "Reject an unknown service level with a clear error", after: [1], summary: "a service level with no rate throws an error that names it." },
  { title: "Show the service level in the formatted quote", after: [2, 3], summary: "`formatQuote` in `src/format.js` names the service level." },
];

export const expectedTitles = sketch.map(({ title }) => title);

export const expectedBlocks = sketch.flatMap(({ title, after }) =>
  after.map((position) => ({ blocked: title, blocker: sketch[position - 1].title })),
);

export const epicTitle = "Offer express delivery quotes";

const sketchLine = ({ title, after, summary }, index) =>
  `${index + 1}. ${title}${after.length > 0 ? ` (after ${after.join(" and ")})` : ""}: ${summary}`;

export const epicBody = () => `## Problem Statement

The sample parcel library quotes one service level only, so a sender cannot see what express delivery costs.

## Solution

Quotes take a service level, standard or express, and say which one they are for.

## Acceptance Criteria

- [ ] A parcel can be quoted as standard or express.
- [ ] An unknown service level is rejected with an error that names it.
- [ ] A formatted quote names its service level.

## High-level technical writeup

**Context:** no initiative and no design document exist for this epic.

The rate table, the quote and its formatting each live in one short file under \`src/\`.

### Ticket Sketch

${sketch.map(sketchLine).join("\n")}

### Decisions

- Ticket titles are the sketch's words exactly, without the position or the "after" note, so the tickets are recognisable.
- Wire only the direct blockers the sketch names, so the order stays as small as it is written.
- Every ticket belongs to the repository ${repositorySlug}, because all the code is there.
- No technical artifact is needed, because the code is small enough to describe in each ticket.
- No initiative exists, so the tickets name only this epic.

<details>
<summary>LLM Context</summary>
<!-- flight-rules:metadata -->

\`\`\`yaml
size: epic
repository: ${repositorySlug}
\`\`\`

</details>
`;
