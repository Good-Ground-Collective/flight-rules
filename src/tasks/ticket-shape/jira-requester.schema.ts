import { z } from "zod";
import type { JiraRequester } from "./jira-requester.js";

/** Accepts any non-null object that has a `request` member. */
export const JiraRequesterSchema = z.custom<JiraRequester>(
  (value) => typeof value === "object" && value !== null && "request" in value,
  { message: "expected a Jira requester" },
);
