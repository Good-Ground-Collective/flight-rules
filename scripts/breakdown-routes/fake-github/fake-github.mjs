import { createServer } from "node:http";
import { graphqlQueries } from "./graphql-queries.mjs";
import { restRoutes } from "./rest-routes.mjs";
import { TrackerRepository } from "./tracker-repository.mjs";

const unknownOperation = "unknown";

const readBody = async (incoming) => {
  let text = "";
  for await (const chunk of incoming) text += chunk;
  return text === "" ? {} : JSON.parse(text);
};

/**
 * A GitHub for one tracker repository, listening on 127.0.0.1. It records every
 * request with the route it came by. A request it does not know is answered
 * with an error, never with an empty answer.
 */
export class FakeGitHub {
  constructor({ owner, name }) {
    this.repository = new TrackerRepository({ owner, name });
    this.requests = [];
    this.refusedHosts = [];
    this.server = createServer((incoming, response) => {
      this.serve(incoming, response).catch((error) => {
        response.writeHead(500, { "content-type": "application/json" });
        response.end(JSON.stringify({ message: error.message }));
      });
    });
  }

  async listen() {
    await new Promise((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    this.port = this.server.address().port;
    this.url = `http://127.0.0.1:${this.port}`;
    return this;
  }

  async close() {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  unknownRequests() {
    return this.requests.filter(({ operation }) => operation === unknownOperation);
  }

  async serve(incoming, response) {
    const url = new URL(incoming.url, this.url);
    const body = await readBody(incoming);

    if (url.pathname === "/__health") return this.send(response, { status: 200, body: {} });
    if (url.pathname === "/__refused-host") {
      this.refusedHosts.push(body);
      return this.send(response, { status: 200, body: {} });
    }

    const route = incoming.headers["x-breakdown-route"];
    const request = { method: incoming.method, url, body, route };
    const answered = url.pathname === "/graphql" ? this.answerGraphql(request) : this.answerRest(request);
    const { operation, write, status } = answered;
    this.requests.push({ method: incoming.method, path: url.pathname, operation, write, route: route ?? null, status });
    return this.send(response, answered);
  }

  answerRest({ method, url, body, route }) {
    const write = method !== "GET";
    const refusal = { operation: unknownOperation, write, status: 501, body: { message: `the fake GitHub does not answer ${method} ${url.pathname}` } };
    const target = /^\/repos\/([^/]+)\/([^/]+)(.*)$/.exec(url.pathname);
    if (route === undefined || target === null) return refusal;

    const [, owner, name, path] = target;
    const known = restRoutes.find((each) => each.method === method && each.path.test(path));
    if (known === undefined) return refusal;

    const answered = this.isTracked(owner, name)
      ? known.answer({ repository: this.repository, params: known.path.exec(path).slice(1), query: url.searchParams, url, body })
      : { status: 404, body: { message: "Not Found" } };
    return { operation: known.operation, write, ...answered };
  }

  answerGraphql({ method, body: { query = "", variables = {} }, route }) {
    const write = /^\s*mutation\b/.test(query);
    const known = graphqlQueries.find((each) => each.matches(query));
    if (route === undefined || method !== "POST" || write || known === undefined) {
      return { operation: unknownOperation, write, status: 200, body: { errors: [{ message: "the fake GitHub does not answer this GraphQL request" }] } };
    }

    const issue = this.isTracked(variables.owner, variables.name) ? this.repository.issues.get(variables.number) : undefined;
    if (issue === undefined) {
      return { operation: known.operation, write, status: 200, body: { data: null, errors: [{ type: "NOT_FOUND", message: "Could not resolve to an issue" }] } };
    }

    const node = known.answer({ repository: this.repository, issue, query, after: variables.after });
    return { operation: known.operation, write, status: 200, body: { data: { repository: { issue: node } } } };
  }

  isTracked(owner, name) {
    return owner === this.repository.owner && name === this.repository.name;
  }

  send(response, { status, body, headers = {} }) {
    response.writeHead(status, { "content-type": "application/json; charset=utf-8", ...headers });
    response.end(JSON.stringify(body));
  }
}
