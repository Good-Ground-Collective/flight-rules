const apiOrigin = "https://api.github.com";

const missing = (message = "Not Found") => ({ status: 404, body: { message } });

const representation = (repository, issue) => ({
  ...issue,
  updated_at: issue.updatedAt,
  labels: issue.labels.map((name) => ({ name })),
  user: { login: repository.owner },
  repository_url: `${apiOrigin}/repos/${repository.owner}/${repository.name}`,
});

const page = (items, { query, url }) => {
  const size = Number(query.get("per_page") ?? 30);
  const number = Number(query.get("page") ?? 1);
  const next = new URL(url);
  next.searchParams.set("page", String(number + 1));

  return {
    status: 200,
    body: items.slice((number - 1) * size, number * size),
    headers: number * size < items.length ? { link: `<${apiOrigin}${next.pathname}${next.search}>; rel="next"` } : {},
  };
};

/** Runs `answer` with the issue the path names, or answers 404 when there is none. */
const onIssue = (answer) => (request) => {
  const issue = request.repository.issues.get(Number(request.params[0]));
  return issue === undefined ? missing() : answer(request, issue);
};

const issueList = (read) =>
  onIssue((request, issue) =>
    page(read(request.repository, issue.number).map((each) => representation(request.repository, each)), request),
  );

const oneIssue = (repository, issue, status = 200) => ({ status, body: representation(repository, issue) });

/**
 * The REST requests the GitHub tracker sends, each with its path under
 * `/repos/{owner}/{repo}`. Any request that is not here is unknown.
 */
export const restRoutes = [
  {
    operation: "repository-read",
    method: "GET",
    path: /^$/,
    answer: ({ repository }) => ({ status: 200, body: { name: repository.name, owner: { login: repository.owner } } }),
  },
  {
    operation: "issue-read",
    method: "GET",
    path: /^\/issues\/(\d+)$/,
    answer: onIssue(({ repository }, issue) => oneIssue(repository, issue)),
  },
  {
    operation: "issue-create",
    method: "POST",
    path: /^\/issues$/,
    answer: ({ repository, body }) => oneIssue(repository, repository.createIssue(body), 201),
  },
  {
    operation: "issue-edit",
    method: "PATCH",
    path: /^\/issues\/(\d+)$/,
    answer: onIssue(({ repository, body }, issue) => {
      repository.updateIssue(issue, body);
      return oneIssue(repository, issue);
    }),
  },
  {
    operation: "comment-list",
    method: "GET",
    path: /^\/issues\/(\d+)\/comments$/,
    answer: onIssue((request) => page([], request)),
  },
  {
    operation: "sub-issue-list",
    method: "GET",
    path: /^\/issues\/(\d+)\/sub_issues$/,
    answer: issueList((repository, number) => repository.subIssues(number)),
  },
  {
    operation: "sub-issue-link",
    method: "POST",
    path: /^\/issues\/(\d+)\/sub_issues$/,
    answer: onIssue(({ repository, body }, issue) => {
      const child = repository.issueWithId(body.sub_issue_id);
      if (child === undefined) return missing();
      repository.linkSubIssue(issue.number, child.number);
      return oneIssue(repository, issue, 201);
    }),
  },
  {
    operation: "parent-read",
    method: "GET",
    path: /^\/issues\/(\d+)\/parent$/,
    answer: onIssue(({ repository }, issue) => {
      const parent = repository.parent(issue.number);
      return parent === undefined ? missing("No parent issue found") : oneIssue(repository, parent);
    }),
  },
  {
    operation: "blocked-by-list",
    method: "GET",
    path: /^\/issues\/(\d+)\/dependencies\/blocked_by$/,
    answer: issueList((repository, number) => repository.blockers(number)),
  },
  {
    operation: "blocking-list",
    method: "GET",
    path: /^\/issues\/(\d+)\/dependencies\/blocking$/,
    answer: issueList((repository, number) => repository.blocking(number)),
  },
  {
    operation: "blocked-by-add",
    method: "POST",
    path: /^\/issues\/(\d+)\/dependencies\/blocked_by$/,
    answer: onIssue(({ repository, body }, issue) => {
      const blocker = repository.issueWithId(body.issue_id);
      if (blocker === undefined) return missing();
      repository.block(issue.number, blocker.number);
      return oneIssue(repository, issue, 201);
    }),
  },
  {
    operation: "blocked-by-remove",
    method: "DELETE",
    path: /^\/issues\/(\d+)\/dependencies\/blocked_by\/(\d+)$/,
    answer: onIssue(({ repository, params }, issue) => {
      const blocker = repository.issueWithId(Number(params[1]));
      if (blocker === undefined) return missing();
      repository.unblock(issue.number, blocker.number);
      return oneIssue(repository, issue);
    }),
  },
  {
    operation: "label-list",
    method: "GET",
    path: /^\/labels$/,
    answer: (request) => page([...request.repository.labels].map((name) => ({ name })), request),
  },
];
