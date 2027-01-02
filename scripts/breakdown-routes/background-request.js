ObjC.import("CFNetwork");

/**
 * Posts to an address through a background URL session, which macOS sends from
 * `nsurlsessiond`, a process outside the caller's sandbox. Runs in `osascript`
 * and returns how it ended: "sent", "unfinished", or "not sent" and why.
 */
function run([identifier, address]) {
  const configuration = $.NSURLSessionConfiguration.backgroundSessionConfigurationWithIdentifier(identifier);
  const session = $.NSURLSession.sessionWithConfiguration(configuration);
  const request = $.NSMutableURLRequest.requestWithURL($.NSURL.URLWithString(address));
  request.HTTPMethod = "POST";

  const task = session.downloadTaskWithRequest(request);
  task.resume;
  for (let waited = 0; waited < 10 && task.state !== $.NSURLSessionTaskStateCompleted; waited += 0.25)
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.25));

  const finished = task.state === $.NSURLSessionTaskStateCompleted;
  session.invalidateAndCancel;
  if (!finished) return "unfinished";
  return task.error.isNil() ? "sent" : `not sent: ${task.error.localizedDescription.js}`;
}
