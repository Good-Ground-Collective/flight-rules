/** The issues, links, comments and labels of one tracker repository, held in memory. */
export class TrackerRepository {
  constructor({ owner, name }) {
    this.owner = owner;
    this.name = name;
    this.issues = new Map();
    this.parents = new Map();
    this.blockedBy = new Map();
    this.labels = new Set();
  }

  /** Adds an issue. Its `id` differs from its number, as on GitHub, so one cannot pass for the other. */
  createIssue({ title, body = "", labels = [], assignee, type }) {
    const number = this.issues.size + 1;
    const issue = {
      number,
      id: 9000 + number,
      title,
      body,
      state: "open",
      labels: [...labels],
      assignee: assignee === undefined ? null : { login: assignee },
      type: type === undefined ? null : { name: type },
      updatedAt: new Date().toISOString(),
    };
    this.issues.set(number, issue);
    for (const label of labels) this.labels.add(label);
    return issue;
  }

  updateIssue(issue, { title, body, labels, state }) {
    if (title !== undefined) issue.title = title;
    if (body !== undefined) issue.body = body;
    if (labels !== undefined) issue.labels = [...labels];
    if (state !== undefined) issue.state = state;
    for (const label of issue.labels) this.labels.add(label);
    issue.updatedAt = new Date().toISOString();
  }

  issueWithId(id) {
    return [...this.issues.values()].find((issue) => issue.id === id);
  }

  subIssues(number) {
    return [...this.parents].filter(([, parent]) => parent === number).map(([child]) => this.issues.get(child));
  }

  parent(number) {
    return this.issues.get(this.parents.get(number));
  }

  linkSubIssue(parent, child) {
    this.parents.set(child, parent);
  }

  blockers(number) {
    return [...(this.blockedBy.get(number) ?? [])].map((blocker) => this.issues.get(blocker));
  }

  blocking(number) {
    return [...this.blockedBy]
      .filter(([, blockers]) => blockers.has(number))
      .map(([blocked]) => this.issues.get(blocked));
  }

  block(blocked, blocker) {
    this.blockedBy.set(blocked, new Set(this.blockedBy.get(blocked)).add(blocker));
  }

  unblock(blocked, blocker) {
    this.blockedBy.get(blocked)?.delete(blocker);
  }

  /** The state as plain data: every issue, and the sub-issue and blocked-by links as pairs of numbers. */
  snapshot() {
    return {
      issues: [...this.issues.values()].map(({ number, title, body, labels }) => ({ number, title, body, labels })),
      subIssues: [...this.parents].map(([child, parent]) => ({ parent, child })),
      blocks: [...this.blockedBy].flatMap(([blocked, blockers]) => [...blockers].map((blocker) => ({ blocked, blocker }))),
    };
  }
}
