# Signing in to Jira

`flight-rules auth login jira` signs you in to Jira, Jira Product Discovery and Confluence through your browser. flight-rules saves the login for your account on this computer and renews it. You need no API token, email or cloud id.

```bash
flight-rules config set jiraHost <host>
flight-rules auth login jira
```

Configure `jiraHost` first, such as `acme.atlassian.net`, so the sign-in knows which site you mean.

## Sign in

The command prints an address and opens it in your browser. Approve the sign-in there. The command waits 10 minutes.

On success it says where the login's secret went:

```text
Signed in for Jira and Confluence on acme.atlassian.net. The login's secret is kept in the keychain.
```

The other place it names is `in the login file, which only you can read`. A sign-in replaces an earlier one.

If the approval covers several sites, the command picks the one you name with `--site`, else your configured host. Otherwise it asks. Without a terminal for input it cannot ask, so it saves nothing and lists the sites.

```bash
flight-rules auth login jira --site <host>
flight-rules auth login jira --port <port>
flight-rules auth login jira --no-browser
```

- `--site` chooses among the approved sites.
- `--port` sets the port on this computer that the browser comes back to, from 1024 to 65535. The default is any free port.
- `--no-browser` prints the address without opening it.

## Sign in over SSH

Over SSH, the command opens no browser. Run it in a terminal on the remote computer:

1. Open the printed address in the browser on your own computer, and approve.
2. The browser ends on a page at `http://127.0.0.1` that does not load. Copy that page's address.
3. Paste it into the terminal and press Enter. The terminal does not show it.

Without a terminal for input, you cannot paste the address.

On a Mac over SSH, the keychain can be locked. The sign-in then fails with an error and leaves your earlier login as it was:

```text
The keychain is locked or may not ask for permission here. Unlock it, or run this where it can ask you.
```

## Which sign-in wins

A Jira token variable wins over the saved login: `JIRA_OAUTH_TOKEN_FILE`, `JIRA_OAUTH_TOKEN`, `JIRA_TOKEN`, `JIRA_API_TOKEN` or `JIRA_API_KEY`. While one is set, flight-rules does not use the login. That holds even when the variable's sign-in is incomplete, such as an API token without an email. See [the variables](https://github.com/Good-Ground-Collective/flight-rules#environment-variables).

The command line, the [mission Stop hook](./mission-stop-hook.md) and the [`mcp` command](./mcp.md) use the saved login. Hooks with a time limit of 5 seconds or less do not. A program that uses the library gets it only with `jiraLogin: true`.

## What is stored where

| What | Where | Holds |
| --- | --- | --- |
| Login file | `~/.flight-rules/auth/jira.json`, or `auth/jira.json` under `FLIGHT_RULES_HOME`; mode 0600 | An access token that lasts up to an hour, the sealed login, the names of your sites, and the login's secret only when no keychain keeps it |
| Keychain entry | Service `flight-rules`, account = the `id` in the login file | The login's secret |

Renewing the login takes both the sealed login and its secret. flight-rules sends them to its sign-in service at `dash.doublel.studio`. Jira and Confluence requests go to Atlassian.

## What this protects against

With the secret in a keychain, someone who copies only the login file can use the access token until it expires. They cannot renew the login.

With the secret in the login file, that file alone is enough to renew the login.

A keychain does not protect against a program that is already running as you. It can ask for the secret.

## Keychains

macOS keeps the secret in the keychain. If the keychain cannot keep it, the sign-in fails. It does not put the secret in the file.

Linux keeps the secret in a keychain, such as GNOME Keyring, when both of these hold:

- `secret-tool` is on `PATH`.
- `DBUS_SESSION_BUS_ADDRESS` is set, as in a desktop session.

Otherwise the secret goes in the login file, and the sign-in says so. It also goes there when the keychain cannot keep it. Examples are a locked keyring, no secret service, and no answer within 2.5 seconds. Other systems use the login file.

On a Linux desktop, a locked keyring can show an unlock prompt. flight-rules waits only 2.5 seconds for it, and the prompt can stay on screen. A sign-in then puts the secret in the login file. To move it to the keychain, unlock the keyring and sign in again. For a secret that is already in the keychain, unlock the keyring, at that prompt or elsewhere, and run the command again.

A session without those two conditions, such as cron, cannot read a secret that is in the keychain. No session can read it while the keychain is locked. A session that cannot read it can use the access token until it expires, but it cannot renew the login.

## Renewal

When a request needs the token and it has less than 10 minutes left, flight-rules renews the login. One process renews at a time, and the others use its result. If a renewal fails while the access token still works, flight-rules uses that token, unless the login has ended.

When Atlassian or the sign-in service no longer accepts the login, it has ended. Sign in again:

```text
The Jira login has ended. Sign in again with `flight-rules auth login jira`.
```

When the sign-in service is down and no access token works, flight-rules keeps the login. Try again later:

```text
The Jira sign-in service could not renew the login. The login is kept; try again in a little while.
```

## Check and sign out

```bash
flight-rules auth status
```

It shows who you are, your sites, whether Confluence was approved, where the secret is and when the login was last renewed. It can renew the login. It exits 0 when you are signed in, and 1 when you are not or the login has ended. It also exits 1 when the access token has expired or Jira refuses it, and the keychain secret needed to renew the login cannot be reached. It also says when a token variable is set, or when the login does not cover your configured site.

```bash
flight-rules auth logout
```

It removes the login file and the keychain entry. A token variable stays in force, so commands keep using it.

Atlassian still lists the app you approved. To remove its access, which covers every site, open [your Connected apps](https://id.atlassian.com/manage-profile/apps) and remove it.

## Problems

| Message | What to do |
| --- | --- |
| ``Nobody is signed in to Jira. Sign in with `flight-rules auth login jira`.`` | Sign in. |
| `The saved Jira login does not cover the configured site …` | Sign in again and approve that site, or correct `jiraHost` or `JIRA_HOST`. |
| `The saved Jira login was not approved for Confluence, so nothing was sent to it. …` | Sign in again and approve Confluence. |
| `Several sites were approved, so nothing was saved. …` | Run the sign-in again with `--site`. |
| `… was not approved in this sign-in, so nothing was saved. …` | Pass `--site` one of the listed sites, or approve the site you want. |
| `The sign-in was not approved in time. Run the command again.` | Approve within 10 minutes. |
| `Port … is already in use. Pick another with --port.` | Pass another port. |
| `The keychain did not answer within 2500 ms. …` | Unlock the keychain, at its prompt if one is on screen, and run the command again. |
| `The Jira login in … keeps its secret in a keychain, and none can be reached from here. …` | Run the command in a desktop session, or sign in again. On Linux, signing in there puts the secret in the file and leaves the earlier keychain entry. |
| `The keychain has no secret for the Jira login in …` | Sign in again. |
| `The Jira login was removed from this computer, but its keychain entry was not …` | Delete the entry the message names. |
| `The Jira login file … is damaged. Remove it and sign in again.` | Delete the file, then sign in. |

## Not tried for real

- **The macOS keychain.** The code has only run against a stand-in for its `security` tool.
- **A live Atlassian sign-in.** The sign-in, renewal and requests have only run against stand-ins.

The Linux keychain code was run by hand against GNOME Keyring in a container: unlocked, locked, and without a session bus. The unlock prompt was seen by running `secret-tool` itself by hand in a container. The automated tests use a stand-in for `secret-tool`.
