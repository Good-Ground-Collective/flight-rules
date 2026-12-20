import { createSign } from "node:crypto";

/** Signs the short-lived RS256 JWT that proves we are the GitHub App. */
export class RsaAppJwt {

  sign(appId: number, pem: string): string {
    const now = Math.floor(Date.now() / 1000);
    const header = this.encode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const payload = this.encode(JSON.stringify({ iss: String(appId), iat: now - 60, exp: now + 540 }));
    const signature = createSign("RSA-SHA256").update(`${header}.${payload}`).sign(pem);
    return `${header}.${payload}.${this.encode(signature)}`;
  }

  private encode(value: string | Buffer): string {
    return Buffer.from(value).toString("base64url");
  }
}
