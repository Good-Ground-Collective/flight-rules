import { StoredRepositorySchema } from "../task-tracker/stored-repository.schema.js";
import { Octokit } from "@octokit/rest";
import { graphql } from "@octokit/graphql";
import { BodyMetadataService } from "../body-metadata/body-metadata.js";
import { ProjectReadmeTooLongError } from "./project-readme-too-long-error.js";
import type { z } from "zod";
import { GitHubTrackerConfigSchema } from "./github-tracker-config.schema.js";
import { ParentNotFoundSchema } from "./parent-not-found.schema.js";
import { UnprocessableSchema } from "./unprocessable.schema.js";
import { MissingScopeSchema } from "./missing-scope/missing-scope.schema.js";
import { GitHubMissingScopeError } from "./missing-scope/missing-scope-error.js";
import { TokenScopesSchema } from "./token-scopes.schema.js";
import { ProjectNotFoundSchema } from "./project-not-found.schema.js";
import { UnsupportedTrackerOperationError } from "../task-tracker/unsupported-tracker-operation-error.js";
import { TaskTrackerPartialWriteError } from "../task-tracker/task-tracker.js";
import { TicketStatusClassifier } from "../ticket-status/ticket-status-classifier.js";
import {
  GitHubIssueRefCodec,
  type IssueRefCodec,
} from "../../git/issue-ref/github-issue-ref-codec.js";
import type { GitHubIssueRef } from "../../git/issue-ref/github-issue-ref.schema.js";
import {
  IssueRefListSchema,
  IssueRefSchema,
  issueListPageSize,
  type IssueListRoute,
  type IssueRef,
  type IssueTarget,
} from "./github-issue-list.schema.js";
import { TokenRequestHook } from "./token-request-hook/token-request-hook.js";
import { GraphqlEpicProgressReader, type EpicProgressReader } from "./epic-progress-reader.js";
import type {
  Attachment,
  Comment,
  CreateEpicInput,
  CreateInitiativeInput,
  CreateTicketInput,
  CreateTechnicalDesignInput,
  EntityMetadata,
  Epic,
  EpicProgress,
  Initiative,
  TaskTracker,
  TechnicalDesign,
  Ticket,
  TrackerPing,
  TrackerUser,
  UpdateEpicInput,
  UpdateInitiativeInput,
  UpdateTechnicalDesignInput,
  UpdateTicketInput,
} from "../task-tracker/task-tracker.js";

export type GitHubTrackerConfig = z.input<typeof GitHubTrackerConfigSchema>;

type OctokitIssueData = Awaited<ReturnType<Octokit["rest"]["issues"]["get"]>>["data"];
type OctokitCommentData = Awaited<
  ReturnType<Octokit["rest"]["issues"]["listComments"]>
>["data"][number];
type OctokitTicketIssueData = {
  number: number;
  state: string;
  labels: Array<string | { name?: string | undefined }>;
  title: string;
  body?: string | null | undefined;
  assignee?: { login: string } | null | undefined;
  user?: { login: string } | null | undefined;
  type?: { name: string } | null | undefined;
  updated_at: string;
};
type CreateIssueRequest = {
  owner: string;
  repo: string;
  title: string;
  body: string;
  labels: string[];
  assignee?: string;
};

type ProjectItemsResponse = {
  repositoryOwner: {
    projectV2?: {
      title: string;
      readme: string | null;
      items: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
        nodes: Array<{
          content: {
            number?: number;
            title?: string;
            repository?: { name: string; owner: { login: string } };
            labels?: { nodes: Array<{ name: string } | null> };
          } | null;
        } | null>;
      };
    } | null;
  } | null;
};

type ProjectItemIdsResponse = {
  node: {
    items?: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: Array<{ content: { id?: string } | null } | null>;
    };
  } | null;
};

/** GitHub documents no limit for a Project README, so it is held to the issue body limit. */
const projectReadmeLimit = 65_536;

export class GitHubTaskTracker implements TaskTracker {
  private octokit: Octokit;
  private gql: ReturnType<typeof graphql.defaults>;
  private readonly signIn: z.output<typeof GitHubTrackerConfigSchema>["signIn"];
  private owner: string;
  private repo: string;
  private readonly bodyMetadata = new BodyMetadataService();
  private readonly linkVisibilityTimeoutMs = 10_000;
  private readonly linkPollIntervalMs = 1_000;
  private readonly epicProgress: EpicProgressReader;
  private readonly refs: IssueRefCodec;

  constructor(props: GitHubTrackerConfig) {
    const config = GitHubTrackerConfigSchema.parse(props);
    const baseUrl = config.baseUrl === undefined ? {} : { baseUrl: config.baseUrl };
    if (typeof config.token === "string") {
      this.octokit = new Octokit({ auth: config.token, ...baseUrl });
      this.gql = graphql.defaults({ ...baseUrl, headers: { authorization: `token ${config.token}` } });
    } else {
      const signer = new TokenRequestHook({
        token: config.token,
        ...(config.evictToken === undefined ? {} : { evictToken: config.evictToken }),
      });
      this.octokit = new Octokit(baseUrl);
      this.octokit.hook.wrap("request", (request, options) => signer.send(request, options));
      this.gql = graphql.defaults({ ...baseUrl, request: { hook: signer.send.bind(signer) } });
    }
    this.signIn = config.signIn;
    this.owner = config.owner;
    this.repo = config.repo;
    this.refs = new GitHubIssueRefCodec({ owner: config.owner, repo: config.repo });
    this.epicProgress = new GraphqlEpicProgressReader({
      gql: (query, variables) => this.query(query, variables),
      refs: this.refs,
      isDone: (issue) =>
        new TicketStatusClassifier().isDone(this.ticketStatus(issue.state, issue.labels)),
    });
  }

  async createEpic(input: CreateEpicInput): Promise<Epic> {
    const body = this.bodyMetadata.splice(input.body, input.metadata ?? {});
    const { data } = await this.octokit.rest.issues.create({
      owner: this.owner,
      repo: this.repo,
      title: input.title,
      body,
      labels: ["epic", ...input.labels],
    });
    const warnings = this.unappliedReporterWarnings(input.reporter);
    return {
      ...(warnings === undefined ? {} : { warnings }),
      id: String(data.number),
      size: "epic",
      status: data.state,
      labels: data.labels.map((l) => this.labelName(l)).filter(Boolean),
      title: data.title,
      body: data.body ?? "",
      childIssues: [],
      comments: [],
      metadata: this.bodyMetadata.parse(data.body ?? ""),
      updatedAt: data.updated_at,
    };
  }

  /**
   * Initiatives are GitHub Projects (v2) owned by the repo owner and linked to
   * the repo. The layered body and its LLM Context block live in the project README; epics are project
   * items. Project numbers are owner-scoped, so they can collide with issue numbers.
   */
  async createInitiative(input: CreateInitiativeInput): Promise<Initiative> {
    const readme = this.composeReadme(input.body, input.metadata ?? {});
    const { repository } = await this.query<{ repository: { id: string; owner: { id: string } } }>(
      `query InitiativeOwner($owner: String!, $repo: String!) {
        repository(owner: $owner, name: $repo) { id owner { id } }
      }`,
      { owner: this.owner, repo: this.repo },
    );
    const { createProjectV2 } = await this.query<{
      createProjectV2: { projectV2: { id: string; number: number; title: string } };
    }>(
      `mutation CreateInitiative($ownerId: ID!, $repositoryId: ID!, $title: String!) {
        createProjectV2(input: { ownerId: $ownerId, repositoryId: $repositoryId, title: $title }) {
          projectV2 { id number title }
        }
      }`,
      { ownerId: repository.owner.id, repositoryId: repository.id, title: input.title },
    );
    const project = createProjectV2.projectV2;
    const id = String(project.number);
    const warnings = this.unappliedReporterWarnings(input.reporter);
    try {
      await this.updateProjectReadme(project.id, readme);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id, cause, warnings });
    }
    return {
      ...(warnings === undefined ? {} : { warnings }),
      id,
      size: "initiative",
      title: project.title,
      body: readme,
      epics: [],
      metadata: this.bodyMetadata.parse(readme),
    };
  }

  async getInitiative(id: string): Promise<Initiative> {
    const number = this.projectNumber(id);
    let title: string | undefined;
    let body: string | undefined;
    const epics: Initiative["epics"] = [];
    let after: string | null = null;
    do {
      const response: ProjectItemsResponse = await this.projectQuery<ProjectItemsResponse>(
        id,
        `query GetInitiative($owner: String!, $number: Int!, $after: String) {
          repositoryOwner(login: $owner) {
            ... on ProjectV2Owner {
              projectV2(number: $number) {
                title
                readme
                items(first: 100, after: $after, archivedStates: [ARCHIVED, NOT_ARCHIVED]) {
                  pageInfo { hasNextPage endCursor }
                  nodes {
                    content {
                      ... on Issue {
                        number
                        title
                        repository { name owner { login } }
                        labels(first: 100) { nodes { name } }
                      }
                    }
                  }
                }
              }
            }
          }
        }`,
        { owner: this.owner, number, after },
      );
      const project = response.repositoryOwner?.projectV2;
      if (!project) throw this.initiativeNotFound(id);
      title = project.title;
      body = project.readme ?? "";
      for (const item of project.items.nodes) {
        const issue = item?.content;
        if (!issue?.number || !issue.repository) continue;
        if (!issue.labels?.nodes.some((label) => label?.name.toLowerCase() === "epic")) continue;
        epics.push({
          id: this.refs.format({
            owner: issue.repository.owner.login,
            repo: issue.repository.name,
            number: issue.number,
          }),
          title: issue.title ?? "",
        });
      }
      after = project.items.pageInfo.hasNextPage ? project.items.pageInfo.endCursor : null;
    } while (after);
    return {
      id,
      size: "initiative",
      title: title ?? "",
      body: body ?? "",
      epics,
      metadata: this.bodyMetadata.parse(body ?? ""),
    };
  }

  async linkEpicToInitiative(epicId: string, initiativeId: string): Promise<void> {
    const epicRef = this.refs.parse(epicId);
    const { repositoryOwner, repository } = await this.projectQuery<{
      repositoryOwner: { projectV2?: { id: string } | null } | null;
      repository: { issue: { id: string } | null };
    }>(
      initiativeId,
      `query LinkEpicTargets($projectOwner: String!, $owner: String!, $repo: String!, $number: Int!, $issue: Int!) {
        repositoryOwner(login: $projectOwner) {
          ... on ProjectV2Owner { projectV2(number: $number) { id } }
        }
        repository(owner: $owner, name: $repo) { issue(number: $issue) { id } }
      }`,
      {
        projectOwner: this.owner,
        owner: epicRef.owner,
        repo: epicRef.repo,
        number: this.projectNumber(initiativeId),
        issue: epicRef.number,
      },
    );
    const projectId = repositoryOwner?.projectV2?.id;
    if (!projectId) throw this.initiativeNotFound(initiativeId);
    if (!repository.issue)
      throw new Error(`epic ${epicId} not found in ${epicRef.owner}/${epicRef.repo}`);
    await this.query(
      `mutation LinkEpicToInitiative($projectId: ID!, $contentId: ID!) {
        addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) { item { id } }
      }`,
      { projectId, contentId: repository.issue.id },
    );
    await this.waitForProjectItem(projectId, repository.issue.id);
  }

  async getEpic(id: string): Promise<Epic> {
    const target = this.issueTarget(id);
    const [issueResponse, commentsResponse, subIssueRefs] = await Promise.all([
      this.octokit.rest.issues.get(target),
      this.octokit.rest.issues.listComments(target),
      this.listIssueRefs("GET /repos/{owner}/{repo}/issues/{issue_number}/sub_issues", target),
    ]);
    const issue = issueResponse.data;
    const body = issue.body ?? "";
    const metadata = this.bodyMetadata.parse(body);

    const childIds = subIssueRefs.map((ref) => this.issueRefId(ref));
    const childIssues = await Promise.all(childIds.map((childId) => this.getTicket(childId)));

    let tdd: TechnicalDesign | undefined;
    if (metadata.tddId !== undefined) {
      const epicRef = this.refs.parse(id);
      tdd = await this.getTechnicalDesign(this.refs.format({ ...epicRef, number: metadata.tddId }));
    }

    return {
      id: this.refs.format(this.refs.parse(id)),
      size: "epic",
      status: issue.state,
      labels: issue.labels.map((l) => this.labelName(l)).filter(Boolean),
      title: issue.title,
      body,
      childIssues,
      comments: commentsResponse.data.map((c) => this.mapComment(c)),
      tdd,
      metadata,
      updatedAt: issue.updated_at,
    };
  }

  /**
   * Reads an epic for progress reporting with one GraphQL request per 100
   * tickets, which carries each ticket's title, state, labels, body and
   * blockers. Comments and the blocking direction are never fetched.
   */
  async getEpicProgress(id: string): Promise<EpicProgress> {
    const ref = this.refs.parse(id);
    const snapshot = await this.epicProgress.read(ref);

    const childIssues = snapshot.tickets.map(({ id: ticketId, issue, blockedBy }) => ({
      ...this.mapTicket(
        { ...issue, updated_at: issue.updatedAt },
        [],
        blockedBy,
        [],
        this.bodyMetadata.parse(issue.body),
        { owner: issue.owner, repo: issue.repo },
      ),
      id: ticketId,
    }));

    return {
      id: this.refs.format(ref),
      title: snapshot.title,
      status: snapshot.state,
      childIssues,
    };
  }

  async createTicket(input: CreateTicketInput): Promise<Ticket> {
    const body = this.bodyMetadata.splice(input.body, {
      ...input.metadata,
      ...(input.repository !== undefined ? { repository: input.repository } : {}),
    });
    const request = {
      owner: this.owner,
      repo: this.repo,
      title: input.title,
      body,
      labels: ["ticket", ...input.labels],
      ...(input.assignee !== undefined ? { assignee: input.assignee } : {}),
    };
    const { data } = await this.createIssue(request, input.kind === "bug" ? "Bug" : undefined);
    const warnings = this.unappliedReporterWarnings(input.reporter);
    if (input.epicId !== undefined) {
      try {
        await this.linkTicketToEpic(String(data.number), input.epicId);
      } catch (cause) {
        throw new TaskTrackerPartialWriteError({ id: String(data.number), cause, warnings });
      }
    }
    const ticket = this.mapTicket(data, [], [], [], this.bodyMetadata.parse(data.body ?? ""));
    return warnings === undefined ? ticket : { ...ticket, warnings };
  }

  async getTicket(id: string): Promise<Ticket> {
    const ref = this.refs.parse(id);
    const target = this.issueTarget(id);
    const [issueResponse, commentsResponse, blockedByRefs, blockingRefs] = await Promise.all([
      this.octokit.rest.issues.get(target),
      this.octokit.rest.issues.listComments(target),
      this.listIssueRefs(
        "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by",
        target,
      ),
      this.listIssueRefs(
        "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocking",
        target,
      ),
    ]);

    const body = issueResponse.data.body ?? "";
    const metadata = this.bodyMetadata.parse(body);
    const blockedBy = blockedByRefs.map((blocker) => this.issueRefId(blocker));
    const blocking = blockingRefs.map((blocked) => this.issueRefId(blocked));

    const ticket = this.mapTicket(
      issueResponse.data,
      commentsResponse.data,
      blockedBy,
      blocking,
      metadata,
      ref,
    );
    return { ...ticket, id: this.refs.format(ref) };
  }

  async getTicketStatus(id: string): Promise<string> {
    const { data } = await this.octokit.rest.issues.get(this.issueTarget(id));
    return this.mapTicket(data, [], [], [], this.bodyMetadata.parse(data.body ?? "")).status;
  }

  async getTicketFormatSignals(
    id: string,
  ): Promise<{ issueType: string; metadata: EntityMetadata }> {
    const { data } = await this.octokit.rest.issues.get(this.issueTarget(id));
    return {
      issueType: data.type?.name ?? "Issue",
      metadata: this.bodyMetadata.parse(data.body ?? ""),
    };
  }

  async linkTicketToEpic(ticketId: string, epicId: string): Promise<void> {
    const epicTarget = this.issueTarget(epicId);
    const ticketRef = this.refs.parse(ticketId);

    const existing = await this.listIssueRefs(
      "GET /repos/{owner}/{repo}/issues/{issue_number}/sub_issues",
      epicTarget,
    );
    if (existing.some((ref) => this.isSameIssue(ref, ticketRef))) return;

    const subIssueId = await this.resolveIssueId(ticketRef);
    await this.octokit.request("POST /repos/{owner}/{repo}/issues/{issue_number}/sub_issues", {
      ...epicTarget,
      sub_issue_id: subIssueId,
    });
  }

  async getTicketEpicId(ticketId: string): Promise<string | null> {
    try {
      const { data } = await this.octokit.request(
        "GET /repos/{owner}/{repo}/issues/{issue_number}/parent",
        this.issueTarget(ticketId),
      );
      return this.issueRefId(IssueRefSchema.parse(data));
    } catch (error) {
      if (ParentNotFoundSchema.safeParse(error).success) return null;
      throw error;
    }
  }

  async blockTicket(ticketId: string, blockedById: string): Promise<void> {
    const ticketRef = this.refs.parse(ticketId);
    const blockerRef = this.refs.parse(blockedById);
    if (this.refs.sameIssue(ticketRef, blockerRef)) throw new Error("a ticket cannot block itself");

    const ticketTarget = this.issueTarget(ticketId);
    const existing = await this.listIssueRefs(
      "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by",
      ticketTarget,
    );
    if (existing.some((ref) => this.isSameIssue(ref, blockerRef))) return;

    const issueId = await this.resolveIssueId(blockerRef);
    await this.octokit.request(
      "POST /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by",
      { ...ticketTarget, issue_id: issueId },
    );
  }

  async unblockTicket(ticketId: string, blockedById: string): Promise<void> {
    const issueId = await this.resolveIssueId(this.refs.parse(blockedById));
    await this.octokit.request(
      "DELETE /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by/{issue_id}",
      { ...this.issueTarget(ticketId), issue_id: issueId },
    );
  }

  async transitionTicket(ticketId: string, status: string): Promise<void> {
    await this.swapStatusLabel(this.issueTarget(ticketId), status);
  }

  /**
   * Closing the issue and setting its status label are both done, so a reader
   * of either signal sees a finished epic.
   */
  async closeEpic(id: string): Promise<void> {
    const target = this.issueTarget(id);
    await this.octokit.rest.issues.update({
      ...target,
      state: "closed",
      state_reason: "completed",
    });
    await this.swapStatusLabel(target, "closed");
  }

  /**
   * The status vocabulary is repo-wide, so no ticket id is needed. Values are
   * lowercased so they round-trip through transitionTicket to the same label.
   */
  async listTransitions(): Promise<string[]> {
    return (await this.statusLabelNames()).map((name) =>
      name.slice("status:".length).replace(/-/g, " ").toLowerCase(),
    );
  }

  /**
   * GitHub labels double as the tracker's type system — `epic`/`ticket` and
   * `status:<slug>` — so a generic label write could silently change a
   * ticket's size or status. Label lifecycle writes are Jira-only.
   */
  addLabel(ticketId: string, label: string): Promise<void> {
    return Promise.reject(
      new UnsupportedTrackerOperationError({
        tracker: "GitHub",
        operation: `adding the label "${label}" to issue #${ticketId}`,
        remedy:
          "GitHub labels encode issue size and status and are owned by the tracker; use --tracker jira",
      }),
    );
  }

  removeLabel(ticketId: string, label: string): Promise<void> {
    return Promise.reject(
      new UnsupportedTrackerOperationError({
        tracker: "GitHub",
        operation: `removing the label "${label}" from issue #${ticketId}`,
        remedy:
          "GitHub labels encode issue size and status and are owned by the tracker; use --tracker jira",
      }),
    );
  }

  async updateEpicMetadata(epicId: string, patch: Partial<EntityMetadata>): Promise<void> {
    const target = this.issueTarget(epicId);
    const { data } = await this.octokit.rest.issues.get(target);
    await this.octokit.rest.issues.update({
      ...target,
      body: this.bodyMetadata.splice(data.body ?? "", patch),
    });
  }

  async updateTicketMetadata(ticketId: string, patch: Partial<EntityMetadata>): Promise<void> {
    const target = this.issueTarget(ticketId);
    const { data } = await this.octokit.rest.issues.get(target);
    await this.octokit.rest.issues.update({
      ...target,
      body: this.bodyMetadata.splice(data.body ?? "", patch),
    });
  }

  async updateInitiativeMetadata(initiativeId: string, patch: Partial<EntityMetadata>): Promise<void> {
    const project = await this.loadProject(initiativeId);
    await this.updateProjectReadme(project.id, this.composeReadme(project.readme, patch));
  }

  async updateEpicDescription(epicId: string, input: UpdateEpicInput): Promise<Epic> {
    await this.replaceIssueBody(epicId, "epic", input);
    try {
      return await this.getEpic(epicId);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: epicId, cause });
    }
  }

  async updateTicketDescription(ticketId: string, input: UpdateTicketInput): Promise<Ticket> {
    await this.replaceIssueBody(ticketId, "ticket", input);
    try {
      return await this.getTicket(ticketId);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: ticketId, cause });
    }
  }

  async updateInitiativeDescription(
    initiativeId: string,
    input: UpdateInitiativeInput,
  ): Promise<Initiative> {
    const project = await this.loadProject(initiativeId);
    const readme = this.composeReadme(input.body, this.bodyMetadata.parse(project.readme));
    await this.updateProjectReadme(project.id, readme, input.title);
    try {
      return await this.getInitiative(initiativeId);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: initiativeId, cause });
    }
  }

  async updateTddMetadata(tddId: string, patch: Partial<EntityMetadata>): Promise<void> {
    const fetchData = await this.query<{
      repository: { discussion: { id: string; body: string } | null };
    }>(
      `query GetDiscussionForUpdate($owner: String!, $repo: String!, $number: Int!) {
        repository(owner: $owner, name: $repo) {
          discussion(number: $number) { id body }
        }
      }`,
      this.discussionVariables(tddId),
    );
    const discussion = fetchData.repository.discussion;
    if (discussion === null) throw new Error(`Discussion #${tddId} not found`);
    await this.query(
      `mutation UpdateDiscussion($discussionId: ID!, $body: String!) {
        updateDiscussion(input: { discussionId: $discussionId, body: $body }) {
          discussion { number }
        }
      }`,
      {
        discussionId: discussion.id,
        body: this.bodyMetadata.splice(discussion.body, patch),
      },
    );
  }

  async createTechnicalDesign(input: CreateTechnicalDesignInput): Promise<TechnicalDesign> {
    const epicRef = this.refs.parse(input.epicId);
    const repoData = await this.query<{
      repository: { id: string; discussionCategory: { id: string } | null };
    }>(
      `query GetRepoAndCategory($owner: String!, $repo: String!, $slug: String!) {
        repository(owner: $owner, name: $repo) {
          id
          discussionCategory(slug: $slug) { id }
        }
      }`,
      { owner: epicRef.owner, repo: epicRef.repo, slug: "tdds" },
    );

    const categoryId = repoData.repository.discussionCategory?.id;
    if (categoryId === undefined) {
      throw new Error(
        'No "TDDs" discussion category found. Create it in the repo\'s GitHub Discussions settings.',
      );
    }

    const body = this.bodyMetadata.splice(input.body, {
      epicId: epicRef.number,
      ...input.metadata,
    });
    const createData = await this.query<{
      createDiscussion: {
        discussion: { number: number; body: string; updatedAt: string; url?: string };
      };
    }>(
      `mutation CreateDiscussion($repositoryId: ID!, $categoryId: ID!, $title: String!, $body: String!) {
        createDiscussion(input: { repositoryId: $repositoryId, categoryId: $categoryId, title: $title, body: $body }) {
          discussion { number body updatedAt url }
        }
      }`,
      { repositoryId: repoData.repository.id, categoryId, title: input.title, body },
    );

    const discussion = createData.createDiscussion.discussion;
    const designId = this.refs.format({ ...epicRef, number: discussion.number });

    try {
      await this.updateEpicMetadata(input.epicId, { tddId: discussion.number });
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: designId, cause });
    }

    return {
      id: designId,
      epicId: input.epicId,
      ...(discussion.url !== undefined ? { url: discussion.url } : {}),
      body: discussion.body,
      comments: [],
      attachments: [],
      metadata: this.bodyMetadata.parse(discussion.body),
      updatedAt: discussion.updatedAt,
    };
  }

  async updateTechnicalDesign(
    id: string,
    input: UpdateTechnicalDesignInput,
  ): Promise<TechnicalDesign> {
    const fetched = await this.query<{
      repository: { discussion: { id: string; body: string } | null };
    }>(
      `query GetDiscussionForEdit($owner: String!, $repo: String!, $number: Int!) {
        repository(owner: $owner, name: $repo) {
          discussion(number: $number) { id body }
        }
      }`,
      this.discussionVariables(id),
    );
    const discussion = fetched.repository.discussion;
    if (discussion === null) throw new Error(`Discussion #${id} not found`);

    const changes = {
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.body === undefined
        ? {}
        : { body: this.bodyMetadata.splice(input.body, this.bodyMetadata.parse(discussion.body)) }),
    };
    await this.query(
      `mutation UpdateDiscussion($discussionId: ID!, $title: String, $body: String) {
        updateDiscussion(input: { discussionId: $discussionId, title: $title, body: $body }) {
          discussion { number }
        }
      }`,
      { discussionId: discussion.id, ...changes },
    );

    try {
      return await this.getTechnicalDesign(id);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id, cause });
    }
  }

  async getTechnicalDesign(id: string): Promise<TechnicalDesign> {
    const designRef = this.refs.parse(id);
    const data = await this.query<{
      repository: {
        discussion: {
          number: number;
          body: string;
          updatedAt: string;
          url?: string;
          comments: {
            nodes: Array<{
              id: string;
              body: string;
              author: { login: string } | null;
              createdAt: string;
              updatedAt: string;
            }>;
          };
        } | null;
      };
    }>(
      `query GetDiscussion($owner: String!, $repo: String!, $number: Int!) {
        repository(owner: $owner, name: $repo) {
          discussion(number: $number) {
            number body updatedAt url
            comments(first: 100) {
              nodes { id body author { login } createdAt updatedAt }
            }
          }
        }
      }`,
      this.discussionVariables(id),
    );

    const discussion = data.repository.discussion;
    if (discussion === null) {
      throw new Error(`Discussion #${id} not found`);
    }
    const metadata = this.bodyMetadata.parse(discussion.body);
    const epicId = this.designEpicId(designRef, metadata.epicId);

    return {
      id: this.refs.format(designRef),
      epicId,
      ...(discussion.url !== undefined ? { url: discussion.url } : {}),
      body: discussion.body,
      comments: discussion.comments.nodes.map((n) => ({
        id: n.id,
        body: n.body,
        author: n.author?.login ?? "",
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
      })),
      attachments: [],
      metadata,
      updatedAt: discussion.updatedAt,
    };
  }

  // eslint-disable-next-line preflight/no-throw-helpers -- a capability stub's whole body is the throw
  assertTechnicalDesignAttachments(): never {
    throw new UnsupportedTrackerOperationError({
      tracker: "GitHub",
      operation: "attaching files to a technical design",
      remedy:
        "GitHub Discussions have no attachment API; use --tracker jira, or reference an image by URL in the body",
    });
  }

  async addTechnicalDesignAttachment(): Promise<Attachment> {
    return this.assertTechnicalDesignAttachments();
  }

  async addTechnicalDesignComment(id: string, body: string): Promise<Comment> {
    const fetchData = await this.query<{
      repository: { discussion: { id: string } | null };
    }>(
      `query GetDiscussionForComment($owner: String!, $repo: String!, $number: Int!) {
        repository(owner: $owner, name: $repo) {
          discussion(number: $number) { id }
        }
      }`,
      this.discussionVariables(id),
    );
    const discussion = fetchData.repository.discussion;
    if (discussion === null) throw new Error(`Discussion #${id} not found`);

    const data = await this.query<{
      addDiscussionComment: {
        comment: {
          id: string;
          body: string;
          author: { login: string } | null;
          createdAt: string;
          updatedAt: string;
        };
      };
    }>(
      `mutation AddDiscussionComment($discussionId: ID!, $body: String!) {
        addDiscussionComment(input: { discussionId: $discussionId, body: $body }) {
          comment { id body author { login } createdAt updatedAt }
        }
      }`,
      { discussionId: discussion.id, body },
    );
    const comment = data.addDiscussionComment.comment;
    return {
      id: comment.id,
      body: comment.body,
      author: comment.author?.login ?? "",
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    };
  }

  async addComment(entityId: string, body: string): Promise<Comment> {
    const { data } = await this.octokit.rest.issues.createComment({
      ...this.issueTarget(entityId),
      body,
    });
    return {
      id: String(data.id),
      body: data.body ?? "",
      author: data.user?.login ?? "",
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  // eslint-disable-next-line preflight/no-throw-helpers -- a capability stub's whole body is the throw
  async addAttachment(ticketId: string, filePath: string): Promise<Attachment> {
    throw new UnsupportedTrackerOperationError({
      tracker: "GitHub",
      operation: `attaching ${filePath} to issue #${ticketId}`,
      remedy:
        "GitHub issues have no attachment API; use --tracker jira, or gh --attach for pull requests",
    });
  }

  async getUsers(): Promise<TrackerUser[]> {
    const { data } = await this.octokit.rest.orgs.listMembers({
      org: this.owner,
      per_page: 100,
    });
    return data.map((member) => ({ accountId: member.login, displayName: member.login }));
  }

  /** Reports no token scopes when the `x-oauth-scopes` header is absent or lists none. */
  async ping(options?: { signal?: AbortSignal }): Promise<TrackerPing> {
    const { headers } = await this.octokit.rest.repos.get({
      owner: this.owner,
      repo: this.repo,
      ...(options?.signal === undefined ? {} : { request: { signal: options.signal } }),
    });
    const header = headers["x-oauth-scopes"];
    const tokenScopes = header === undefined ? [] : TokenScopesSchema.parse(header);
    return tokenScopes.length === 0 ? {} : { tokenScopes };
  }

  /**
   * Some repositories may reject an issue type they do not define, so a 422 on
   * a typed create is retried once without the type; the body's metadata.kind
   * still records the bug.
   */
  private async createIssue(request: CreateIssueRequest, type: string | undefined) {
    if (type === undefined) return this.octokit.rest.issues.create(request);
    try {
      return await this.octokit.rest.issues.create({ ...request, type });
    } catch (error) {
      if (!UnprocessableSchema.safeParse(error).success) throw error;
      return this.octokit.rest.issues.create(request);
    }
  }

  /**
   * GitHub lists a new project item a few seconds after adding it, so a read
   * straight after a link can miss the epic. Poll until it is listed, up to
   * the timeout; the link has already succeeded, so a timeout is not an error.
   */
  private async waitForProjectItem(projectId: string, contentId: string): Promise<void> {
    const deadline = Date.now() + this.linkVisibilityTimeoutMs;
    while (!(await this.projectListsItem(projectId, contentId))) {
      if (Date.now() >= deadline) return;
      await new Promise((resolve) => setTimeout(resolve, this.linkPollIntervalMs));
    }
  }

  private async projectListsItem(projectId: string, contentId: string): Promise<boolean> {
    let after: string | null = null;
    do {
      const response: ProjectItemIdsResponse = await this.query<ProjectItemIdsResponse>(
        `query InitiativeItemIds($projectId: ID!, $after: String) {
          node(id: $projectId) {
            ... on ProjectV2 {
              items(first: 100, after: $after, archivedStates: [ARCHIVED, NOT_ARCHIVED]) {
                pageInfo { hasNextPage endCursor }
                nodes { content { ... on Issue { id } } }
              }
            }
          }
        }`,
        { projectId, after },
      );
      const items = response.node?.items;
      if (!items) return false;
      if (items.nodes.some((item) => item?.content?.id === contentId)) return true;
      after = items.pageInfo.hasNextPage ? items.pageInfo.endCursor : null;
    } while (after);
    return false;
  }

  /** Every GraphQL request goes through here, so a token without a needed scope is reported the same way everywhere. */
  private async query<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    try {
      return await this.gql<T>(query, variables);
    } catch (error) {
      const missing = MissingScopeSchema.safeParse(error);
      if (!missing.success) throw error;
      throw new GitHubMissingScopeError({ scope: missing.data, signIn: this.signIn, cause: error });
    }
  }

  private projectNumber(initiativeId: string): number {
    const number = Number(initiativeId);
    if (!Number.isInteger(number) || number <= 0) {
      throw new Error(`initiative id must be a GitHub Project number, got "${initiativeId}"`);
    }
    return number;
  }

  /** Runs a project lookup, mapping GitHub's NOT_FOUND on `projectV2` to a readable error. */
  private async projectQuery<T>(
    initiativeId: string,
    query: string,
    variables: Record<string, unknown>,
  ): Promise<T> {
    try {
      return await this.query<T>(query, variables);
    } catch (error) {
      const parsed = ProjectNotFoundSchema.safeParse(error);
      if (
        parsed.success &&
        parsed.data.errors.some((e) => e.type === "NOT_FOUND" && e.path?.includes("projectV2"))
      ) {
        throw this.initiativeNotFound(initiativeId);
      }
      throw error;
    }
  }

  private initiativeNotFound(initiativeId: string): Error {
    return new Error(
      `initiative ${initiativeId} not found: no GitHub Project #${initiativeId} owned by ${this.owner}`,
    );
  }

  private async loadProject(initiativeId: string): Promise<{ id: string; readme: string }> {
    const { repositoryOwner } = await this.projectQuery<{
      repositoryOwner: { projectV2?: { id: string; readme?: string | null } | null } | null;
    }>(
      initiativeId,
      `query InitiativeProject($owner: String!, $number: Int!) {
        repositoryOwner(login: $owner) {
          ... on ProjectV2Owner { projectV2(number: $number) { id readme } }
        }
      }`,
      { owner: this.owner, number: this.projectNumber(initiativeId) },
    );
    const project = repositoryOwner?.projectV2;
    if (!project) throw this.initiativeNotFound(initiativeId);
    return { id: project.id, readme: project.readme ?? "" };
  }

  private unappliedReporterWarnings(reporter: string | undefined): string[] | undefined {
    if (reporter === undefined) return undefined;
    return [`The reporter ${reporter} was not applied: GitHub does not let a reporter be set.`];
  }

  /** The README to store: the body with its metadata spliced in, refused when too long to be written. */
  private composeReadme(body: string, metadata: Partial<EntityMetadata>): string {
    const readme = this.bodyMetadata.splice(body, metadata);
    if (readme.length > projectReadmeLimit) {
      throw new ProjectReadmeTooLongError({ length: readme.length, limit: projectReadmeLimit });
    }
    return readme;
  }

  private async updateProjectReadme(
    projectId: string,
    readme: string,
    title?: string,
  ): Promise<void> {
    await this.query(
      `mutation UpdateInitiative($input: UpdateProjectV2Input!) {
        updateProjectV2(input: $input) { projectV2 { id } }
      }`,
      { input: { projectId, readme, ...(title !== undefined ? { title } : {}) } },
    );
  }

  private async replaceIssueBody(
    id: string,
    role: string,
    input: { body: string; title?: string | undefined; labels?: string[] | undefined },
  ): Promise<void> {
    const target = this.issueTarget(id);
    const { data } = await this.octokit.rest.issues.get(target);
    const body = this.bodyMetadata.splice(input.body, this.bodyMetadata.parse(data.body ?? ""));
    await this.octokit.rest.issues.update({
      ...target,
      body,
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.labels !== undefined
        ? { labels: this.mergeLabels(data.labels, role, input.labels) }
        : {}),
    });
  }

  /**
   * The label set to write on an edit: the caller's labels plus the role
   * (`epic`/`ticket`) and any `status:` label the issue already carries, so a
   * `--labels` edit replaces the free-form labels without dropping the ones the
   * factory manages.
   */
  private mergeLabels(current: OctokitIssueData["labels"], role: string, next: string[]): string[] {
    const preserved = new Set<string>([role]);
    for (const label of current) {
      const name = this.labelName(label);
      if (name.startsWith("status:")) preserved.add(name);
    }
    for (const name of next) preserved.add(name);
    return [...preserved];
  }

  private async resolveIssueId(ref: GitHubIssueRef): Promise<number> {
    const { data } = await this.octokit.rest.issues.get({
      owner: ref.owner,
      repo: ref.repo,
      issue_number: ref.number,
    });
    return data.id;
  }

  /** A numeric epicId lives in the design's own repository; a stored qualified id is normalised. */
  private designEpicId(designRef: GitHubIssueRef, stored: EntityMetadata["epicId"]): string {
    if (stored === undefined) return "";
    if (typeof stored === "number") return this.refs.format({ ...designRef, number: stored });
    return this.refs.format(this.refs.parse(stored));
  }

  private discussionVariables(id: string): { owner: string; repo: string; number: number } {
    const ref = this.refs.parse(id);
    return { owner: ref.owner, repo: ref.repo, number: ref.number };
  }

  private issueTarget(id: string): IssueTarget {
    const ref = this.refs.parse(id);
    return { owner: ref.owner, repo: ref.repo, issue_number: ref.number };
  }

  private isSameIssue(listed: IssueRef, ref: GitHubIssueRef): boolean {
    return this.refs.sameIssue(this.refs.parse(this.issueRefId(listed)), ref);
  }

  private issueRefId(ref: IssueRef): string {
    return this.refs.formatFromRepositoryUrl(ref.repositoryUrl, ref.number);
  }

  /**
   * Every issue GitHub lists for a sub-issue or dependency route, one page of
   * 100 at a time, so an epic or ticket with more links than a page is not cut off.
   */
  private async listIssueRefs(route: IssueListRoute, target: IssueTarget): Promise<IssueRef[]> {
    const refs: IssueRef[] = [];
    for (let page = 1; ; page++) {
      const { data } = await this.octokit.request(route, {
        ...target,
        per_page: issueListPageSize,
        page,
      });
      const pageRefs = IssueRefListSchema.parse(data);
      refs.push(...pageRefs);
      if (pageRefs.length < issueListPageSize) return refs;
    }
  }

  /**
   * Every `status:` label the repo defines, paginated so a repo with more than
   * one page of labels cannot silently omit some. The vocabulary is repo-wide,
   * so a transition reads the labels of the repository the ticket lives in.
   */
  private async statusLabelNames(owner = this.owner, repo = this.repo): Promise<string[]> {
    const labels = await this.octokit.paginate(this.octokit.rest.issues.listLabelsForRepo, {
      owner,
      repo,
      per_page: 100,
    });
    return labels
      .map((label) => this.labelName(label))
      .filter((name) => name.startsWith("status:"));
  }

  /**
   * GitHub has no native in-progress/in-review concept, so status is encoded
   * as a `status:<slug>` label (matching the epic/ticket label convention).
   * A label the repo already defines under different capitalisation is the
   * same status, so its exact name is reused rather than adding a second label.
   */
  private async swapStatusLabel(target: IssueTarget, status: string): Promise<void> {
    const slug = `status:${status.trim().toLowerCase().replace(/\s+/g, "-")}`;
    const existing = await this.statusLabelNames(target.owner, target.repo);
    const label = existing.find((name) => name.toLowerCase() === slug) ?? slug;
    const { data: issue } = await this.octokit.rest.issues.get(target);
    const stale = issue.labels
      .map((l) => this.labelName(l))
      .filter((name) => name.startsWith("status:") && name.toLowerCase() !== label.toLowerCase());
    for (const name of stale) {
      await this.octokit.rest.issues.removeLabel({ ...target, name });
    }
    await this.octokit.rest.issues.addLabels({ ...target, labels: [label] });
  }

  private labelName(label: string | { name?: string | undefined }): string {
    if (typeof label === "string") return label;
    return label.name ?? "";
  }

  private mapComment(c: OctokitCommentData): Comment {
    return {
      id: String(c.id),
      body: c.body ?? "",
      author: c.user?.login ?? "",
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    };
  }

  private ticketStatus(state: string, labels: string[]): string {
    const statusLabel = labels.find((name) => name.startsWith("status:"));
    return state === "closed" || statusLabel === undefined
      ? state
      : statusLabel.slice("status:".length);
  }

  private mapTicket(
    issue: OctokitTicketIssueData,
    comments: OctokitCommentData[],
    blockedBy: string[] = [],
    blocking: string[] = [],
    metadata: EntityMetadata = {},
    home?: { owner: string; repo: string },
  ): Ticket {
    const labels = issue.labels.map((l) => this.labelName(l)).filter(Boolean);
    return {
      id: String(issue.number),
      size: "ticket",
      status: this.ticketStatus(issue.state, labels),
      labels,
      statusLabels: labels
        .filter((name) => name.startsWith("status:"))
        .map((name) => name.slice("status:".length)),
      title: issue.title,
      body: issue.body ?? "",
      comments: comments.map((c) => this.mapComment(c)),
      assignee: issue.assignee?.login ?? null,
      attachments: [],
      reporter: issue.user?.login ?? null,
      issueType: issue.type?.name ?? "Issue",
      blockedBy,
      blocking,
      repository: StoredRepositorySchema.parse(metadata.repository),
      ...this.trackerRepositoryField(home),
      metadata,
      updatedAt: issue.updated_at,
    };
  }

  /** `trackerRepository` is set only for an issue living outside the configured repository, so a local ticket's shape is unchanged. */
  private trackerRepositoryField(home: { owner: string; repo: string } | undefined): {
    trackerRepository?: string;
  } {
    const foreign = home === undefined ? null : this.refs.foreignRepository(home);
    return foreign === null ? {} : { trackerRepository: foreign };
  }
}
