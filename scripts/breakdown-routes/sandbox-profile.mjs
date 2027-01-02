import { join } from "node:path";

const quoted = (path) => JSON.stringify(path);

/** Where programs installed on top of the system live. */
const addedProgramFolders = ["/opt/homebrew", "/usr/local"];

/** What `path_helper` reads when a login shell asks it to put the system's folders first on PATH. */
const loginPathLists = `(literal "/private/etc/paths") (subpath "/private/etc/paths.d")`;

/**
 * The only services outside the sandbox that a session may talk to. The list is
 * short because such a service works for its caller without the caller's limits:
 * `nsurlsessiond` sends requests, `trustd` fetches certificates, LaunchServices
 * starts programs. Claude reads its sign-in from the keychain through the first
 * of these two, and Node looks up the user's name through the second. Neither
 * sends requests, starts programs or drives apps for a caller.
 */
const reachableServices = ["com.apple.SecurityServer", "com.apple.system.opendirectoryd.libinfo"];

const subpaths = (paths) => paths.map((path) => `(subpath ${quoted(path)})`).join(" ");

/**
 * The macOS sandbox profile of one session. It may connect only to the given
 * ports on localhost, write only in its own folder, and read of the real home
 * only what Claude needs to start signed in.
 *
 * A program that something outside the sandbox starts or drives has none of
 * these limits, so a session may not open apps or links (`lsopen`), send Apple
 * events to another app (`appleevent-send`) or hand a job to launchd
 * (`job-creation`), and may look up only the Mach services it needs
 * (`mach-lookup`). Everything the profile does not name stays allowed.
 *
 * A session's shell commands run in a login shell, which would put the system's
 * and Homebrew's folders before the session's own on PATH and so run the real
 * `gh` instead of the stub. With the lists of those folders unreadable, PATH
 * stays as the session set it. The programs installed on top of the system are
 * unreadable as well, so none of them can run; a folder of theirs on PATH would
 * end a program's PATH search with an error, which is why the order has to be
 * kept. Node's installation stays readable wherever it is.
 *
 * The order of the rules matters: a later one wins over an earlier one.
 */
export function sandboxProfile({ ports, sessionFolder, runFolder, realHome, nodeInstallation }) {
  const closed = subpaths([realHome, "/private/tmp"]);
  const home = (path) => quoted(join(realHome, path));

  return `(version 1)
(allow default)
(deny network*)
(deny lsopen appleevent-send job-creation mach-lookup)
(allow mach-lookup ${reachableServices.map((name) => `(global-name ${quoted(name)})`).join(" ")})
${ports.map((port) => `(allow network-outbound (remote ip "localhost:${port}"))`).join("\n")}
(deny file-write*)
(allow file-write* ${subpaths([sessionFolder, "/dev"])})
(deny file-read* ${closed} ${subpaths([runFolder])})
(allow file-read-metadata ${closed})
(deny file-read* ${subpaths(addedProgramFolders)} ${loginPathLists})
(allow file-read* (literal ${quoted(realHome)}) (literal ${home(".claude.json")}) (literal ${home(".claude")}) (literal ${home(".claude/.credentials.json")}) (subpath ${home("Library/Keychains")}) (subpath ${home(".local/share/claude")}) ${subpaths([nodeInstallation, sessionFolder])})
`;
}
