import { createServer } from "node:http";
import { connect } from "node:net";

const modelApi = "api.anthropic.com:443";

/**
 * The only way out of a session: a proxy that tunnels to the model's API and to
 * nothing else, and records each host it refused. With `allowModel` off it
 * refuses the model's API too.
 */
export class ModelProxy {
  constructor({ allowModel }) {
    this.allowModel = allowModel;
    this.refusedHosts = [];
    this.sockets = new Set();
    this.server = createServer((request, response) => {
      this.refusedHosts.push(request.headers.host ?? "unknown");
      response.writeHead(403).end();
    });
    this.server.on("connect", (request, client, head) => this.tunnel(request.url, client, head));
    this.server.on("connection", (socket) => {
      this.sockets.add(socket);
      socket.on("close", () => this.sockets.delete(socket));
    });
  }

  async listen() {
    await new Promise((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    this.port = this.server.address().port;
    return this;
  }

  async close() {
    for (const socket of this.sockets) socket.destroy();
    await new Promise((resolve) => this.server.close(resolve));
  }

  tunnel(target, client, head) {
    client.on("error", () => client.destroy());
    if (!this.allowModel || target !== modelApi) {
      this.refusedHosts.push(target);
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }

    const [host, port] = target.split(":");
    const upstream = connect(Number(port), host, () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on("error", () => client.destroy());
    client.on("close", () => upstream.destroy());
  }
}
