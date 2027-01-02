const pageOf = (items, after, size) => {
  const start = Number(after ?? 0);
  const end = start + size;
  return {
    pageInfo: { hasNextPage: end < items.length, endCursor: String(Math.min(end, items.length)) },
    nodes: items.slice(start, end),
  };
};

const pageSize = (query, field) => Number(new RegExp(`${field}\\(first: (\\d+)`).exec(query)[1]);

const repositoryNode = (repository) => ({ name: repository.name, owner: { login: repository.owner } });

const blockerPage = (repository, number, after, size) =>
  pageOf(
    repository.blockers(number).map((blocker) => ({ number: blocker.number, repository: repositoryNode(repository) })),
    after,
    size,
  );

const ticketNode = (repository, issue, blockers) => ({
  number: issue.number,
  repository: repositoryNode(repository),
  title: issue.title,
  state: issue.state.toUpperCase(),
  body: issue.body,
  updatedAt: issue.updatedAt,
  labels: { nodes: issue.labels.map((name) => ({ name })) },
  blockedBy: blockerPage(repository, issue.number, null, blockers),
});

/** The two queries the epic progress reader sends, told apart by the field each one pages. */
export const graphqlQueries = [
  {
    operation: "graphql-epic",
    matches: (query) => query.includes("subIssues("),
    answer: ({ repository, issue, query, after }) => {
      const tickets = pageOf(repository.subIssues(issue.number), after, pageSize(query, "subIssues"));
      const nodes = tickets.nodes.map((each) => ticketNode(repository, each, pageSize(query, "blockedBy")));
      return { title: issue.title, state: issue.state.toUpperCase(), subIssues: { ...tickets, nodes } };
    },
  },
  {
    operation: "graphql-blockers",
    matches: (query) => query.includes("blockedBy(") && !query.includes("subIssues("),
    answer: ({ repository, issue, query, after }) => ({
      blockedBy: blockerPage(repository, issue.number, after, pageSize(query, "blockedBy")),
    }),
  },
];
