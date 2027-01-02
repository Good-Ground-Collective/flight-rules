/**
 * How many of one route's calls failed, and how many of those were retried: a
 * failed call followed, among the same route's calls, by one of the same
 * operation.
 */
export function callCounts(calls) {
  return {
    made: calls.length,
    failed: calls.filter((call) => call.failed).map(({ operation }) => operation),
    retries: calls.filter((call, index) => call.failed && calls.slice(index + 1).some((later) => later.operation === call.operation)).length,
  };
}
