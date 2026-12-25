# Source layout and independent commands

The suite separates **feature implementations**, **CopyQ command bodies**, and
**distributable INI files**. A command can be a standalone import without carrying
every feature in the suite. No extra runtime module installation is required.

## Where to make a change

| Concern | Source |
|---|---|
| Secret detection, redaction and safety decisions | `src/core/secrets.js` |
| Shared protection notifications and filtering | `src/runtime/secret-protection-fragment.js` |
| Browser-image capture recovery shared by both protection options | `src/runtime/clipboard-image.js` |
| Recovery of missing plain text shared by both protection options | `src/runtime/clipboard-text.js` |
| Confirmed one-time save notification action | `src/runtime/secret-save-once.js` |
| Native Windows notification transport | `src/runtime/secret-native-notification.js` |
| URL recognition and credential URL rules | `src/core/urls.js` |
| Technical artifact detection | `src/core/artifacts.js` |
| Source-code detection, for routing and for secret redaction | `src/core/code.js` |
| Destination precedence | `src/core/routing.js` |
| Frequency identity, migration, counts and dismissal | `src/core/frequency.js` |
| Trash expiry | `src/core/trash.js` |
| Markdown detection | `src/core/markdown.js` |
| Title/upper/lower casing | `src/core/casing.js` |
| HTML colour cleanup and conversion to plain text | `src/core/html.js` |
| JSON and regex validation | `src/core/json.js`, `src/core/regex.js` |
| Individual CopyQ command bodies | One file per command under `src/runtime/` |
| Reading the selection of another application | `src/runtime/command-source.js` |
| Throwaway CopyQ sessions for the build and the tests | `modules/CopyQ.Isolated.psm1` |
| Command identities, names, shortcuts and activation flags | `src/commands.js` |
| Published source/output map, dropped commands and compatibility metadata | `manifest/public-commands.json` |
| When each command last changed (generated) | `manifest/updates.json` |
| Setup: what it does | `modules/CopyQ.Setup.psm1` |
| Setup: the window and its wording | `modules/CopyQ.SetupWindow.psm1` |
| Setup: planning changes and comparing commands, inside CopyQ | `scripts/setup/command-plan.js`, `scripts/setup/bridge.js` |

Core modules are ordinary JavaScript modules: they can be imported directly in
Node and have no dependency on a running CopyQ server. The `core-node.js`,
`runtime.js`, `secrets.js`, `routing.js`, and `frequency.js` entry points retain
compatibility for existing repository consumers; they are not duplicate
implementations. The old `shared-core.js` implementation monolith is gone.

## Building an independent import

`src/bundle-core.js` declares a small, explicit dependency graph. At build time it
embeds only the requested core modules and their dependencies. For example:

- Title case includes casing, not secret detection or frequency tracking.
- Markdown includes Markdown and code detection, not the router.
- Undo includes frequency-state recovery, not secret detection or text routing.
- Protection-only includes secrets, their common/URL/code helpers and HTML-to-text
  conversion, not routing or frequency tracking.
- Clipboard Router includes safety, routing, HTML-to-text and frequency modules.

The one-time save action belongs to protection, not routing. Both variants embed
`secret-save-once.js` and `secret-native-notification.js` with only their secret
core dependencies. An asynchronous `action()` receives generated code containing
a fingerprint, random notice IDs and an optional router destination, never
original text or event MIME data.
The action is passed as one Windows command line of at most 32,767 characters, so
the builder removes its comments and indentation and refuses one that is too long.
The builder forbids CopyQ's percent-1 substitution placeholder in that worker so
`action()` cannot implicitly inject clipboard text. Routing is not blocked while
the toast waits. SnoreToast has its own bounded activation wait; no resident
service or polling timer is added.

The worker resolves `snoretoast.exe` beside `info('exe')`, uses the existing
`copyq` app identity and a short toast, and accepts only body-click exit code 0.
It reads CopyQ's embedded `:/images/logo.png` into a unique temporary PNG and
passes that file with SnoreToast's `-p` option. Only public icon bytes are written,
never clipboard content. The file is closed before delivery and removed after
the helper returns, including dismissal, expiry or failure; Qt also provides
automatic removal when the temporary-file object is destroyed. If extracting
the icon fails, the native notification still works with the helper's default
image. The standalone and integrated commands share this implementation.
Codes 1/2/3 do nothing. Missing helpers and errors leave protection intact and
report `SAVE_UNAVAILABLE`. Only generic notification text and a random ID reach
the helper. `secret_notification_current` holds only the latest random ID:
new workers attempt to close a predecessor, callbacks check ownership, and
cleanup targets only their own toast. A queued supersession can leave an older
toast visible until expiry, without authorizing its callback. The single ID
remains until the next dispatch replaces it;
there is no non-atomic check-then-clear that could erase a newer request. No
secret, fingerprint, or allowlist is persisted there.

After a click, the save action reads the current clipboard, revalidates its
fingerprint, metadata and notification ownership before and after confirmation,
then inserts plain text without rerunning classification or frequency counting.
The router supplies the same destination used for the redacted item, from one
shared destination map in its runtime builder. Standalone protection and ignored
values supply no routed destination and use configured main history instead.
A removed routed tab fails the save rather than silently changing destination.
Mixed originals are added separately; sanitized history is
not modified. There is no extra command object or runtime source file to install.
Old Notification Centre entries and restarts are not durable callbacks.
See the [user contract](../README.md#save-an-ignored-item-or-redacted-original-once).

Each runtime command declares its required modules. `src/runtime/command-source.js`
combines them with its body. The existing PowerShell builder exports the result
through an isolated CopyQ 16 session. The final INI contains all required code:
CopyQ does not need Node, these source files, `require()` from disk, or the checkout
to run a core command. OCR, highlighting and Markdown rendering
use their optional external tools.

The small generated module shim resolves embedded modules only; it cannot load
files or packages. It is generated deterministically, without a new build-tool
dependency. Edit source files, not generated INIs.

## Why keep a combined Clipboard Router?

For users, this is one automatic command combining **history protection, tab
sorting and Frequent indexing**. "Router" describes choosing a destination tab,
not networking. The protection-only alternative contains the first feature on
its own, with the same detection rules; it is not an add-on to the router.

The combined setup still needs one agreed order: safety, frequency eligibility,
index updates, and primary destination. Separate source modules provide clarity
without making users manually coordinate several competing automatic handlers.

The display name **Clipboard Router** replaces **Canonical Dispatcher**. Its
internal identity remains `canonical.dispatcher`, and its individual filename
remains `commands/individual/canonical-dispatcher.ini`, so existing replacement
instructions and integrations remain compatible. `canonical` is the historical
namespace, not a CopyQ requirement.

## Options considered and not used

**A scanner such as Betterleaks instead of the password guess (December 2026).**
A scanner recognizes the formats of real keys, so it leaves far more harmless text
alone. But passwords copied by themselves have no format to recognize, and more of
them would be saved. It is also another program to install and update. On the same
made-up samples:

| | Harmless copies hidden or left out, of 96 | Secrets caught, of 80 |
|---|---|---|
| This filter before December 2026 | 53 | 76 |
| This filter now | 36 | 75 |
| Betterleaks 2.0.3 with a few extra rules | 1 | 61 |

Most of the 36 are IDs copied by themselves, which a notification offers to save.
Leaving out lone text that looks like a password or key is deliberate, so the guess
stays, with exceptions for 40-character commit IDs and ordinary file names. Bare UUIDs
stay excluded because some services issue API keys in that form.

**Translation in the suite (December 2026).** Translate to English needed an Azure
account with a payment card, and no clearly better engine for Hebrew was found. The
free offline models that were tried changed meanings, such as the day of the week.

## Choose one safety handler

- **Integrated setup:** install Clipboard Router. This preserves the existing
  routing, redaction and Frequent behaviour. The normal bundles include it.
- **Protection-only setup:** install
  `commands/alternatives/secret-protection.ini`. It excludes/redacts secrets but
  does not choose tabs, count copies or create a Frequent index. Existing external
  routing commands can run afterward on sanitized data.

Do not enable both. Both handlers check for an enabled counterpart or duplicate
handler identity and fail closed with `SECRET_HANDLER_CONFLICT` before processing
the item. Remove the extra handler rather than ignoring that notification.
Whichever handler is chosen must be the first automatic command: a later guard
cannot undo earlier commands' writes or network requests.

The standalone alternative is **not** bundled into `all.ini`. There are 17
commands in the integrated suite, with one additional optional alternative. The
Moonlander bundle and its F13/F19/F22 ownership remain unchanged.

## Browser-image capture recovery

CopyQ 16's [clipboard capture implementation](https://github.com/hluk/CopyQ/blob/v16.0.0/src/common/common.cpp)
can skip binary image formats when text is available. Its
[clipboard guard](https://github.com/hluk/CopyQ/blob/v16.0.0/src/common/clipboarddataguard.cpp)
can synthesize that text even without an advertised `text/plain` format. For a
browser image this can be its `blob:` URI, leaving automatic commands without
the PNG that is still available on the Windows clipboard.

The shared adapter handles only this narrow case: captured text must be a
browser blob URI. A captured URI-list value, if present, must match; a text-only
capture is also supported. The current clipboard must have an `image/*` format
or Qt/native PNG image metadata, no advertised plain text, and matching text
and URI. Hidden, CopyQ-owned and concealed data are excluded. It reads the
native PNG (or CopyQ's PNG conversion), validates its signature, checks the
current clipboard again, and adds `image/png` to automatic-command data. Later
image handlers run normally. It does not fetch a URI, write the Windows
clipboard, create a save-once action, or change frequency state. A matched image
whose PNG cannot be recovered is excluded with `IMAGE_CAPTURE_FAILED`.

The isolated regression uses the four observed capture formats (CopyQ current
tab, output tab, owner-window-title metadata, and plain text), without URI or
HTML. It supplies this automatic-command data separately
from fixture-backed current-clipboard reads. It verifies real CopyQ command
chaining, image-tab placement and byte-exact PNG storage; it does not claim to
reproduce WhatsApp's native clipboard producer. Live WhatsApp acceptance is a
separate check.

## Copies without plain text

CopyQ reads each clipboard format separately. While another program holds the
clipboard, `text/plain` can come back empty although the HTML was read, and the
item then reaches automatic commands without any text to check. CopyQ also saves
an item unchanged when an automatic command fails with an error. The shared
fragment therefore restores the missing text before classification, and leaves
the item out if that or the classification throws. File lists pass as before, and so do images
unless their HTML holds a secret.

## Verification and recovery

Run `npm test`, `npm run build`, and the PowerShell tests. Tests execute feature
modules directly and in generated CopyQ code, exercise actual isolated tab
storage, and check that unrelated helpers are absent from narrow imports.

Use Windows and a normal-user PowerShell 7 session in the repository root.
The exporter requires CopyQ **16.0.0** for repeatable output. The tested toolchain
uses Node 24 with npm, Git for Windows, and Pester **3.4.0**; Pester 5 assertion
syntax is not interchangeable. OCR and highlighting tests need their external
tools. Start every throwaway CopyQ with
`Start-IsolatedCopyQServer`: its windows and messages stay on a separate, invisible
Windows desktop, and it does not collect what you copy meanwhile.

Run each step only after the preceding step succeeds:

```powershell
npm test
npm run build
Import-Module Pester -RequiredVersion 3.4.0
$copyqTests = Invoke-Pester .\tests -PassThru
if ($copyqTests.FailedCount) { throw 'CopyQ tests failed' }
```

The build generates 17 individual commands, one standalone protection
alternative, and three bundles. It imports the generated files back into an
isolated CopyQ session to check them. Building does not install commands into
the normal CopyQ session. Repeating a build rewrites the generated exports;
resolve failed tests before activating or publishing changes.

The build also updates `manifest/updates.json`. It holds a digest and a date for each
command and for the suite, and a date moves only when its digest does. Setup shows these
dates, and its **Check for updates** button compares the copy on `main` with the local
one. A Node test fails when a command or a Setup file changed without a new build.

To drop a command, remove its sources and add its identity and name to `retired` in
`manifest/public-commands.json`. Setup then offers to remove it from CopyQ.

For command backups, use CopyQ's native **Save Commands** / **Load Commands**
format. A naive `JSON.stringify(commands())` round-trip loses regular-expression
fields and is not an equivalent backup. Never edit live configuration files while
CopyQ is running.

### Disposable verification storage

Use `.backup-scratch/` for generated test/build state. Set `TEMP` and `TMP` to
its absolute path only in the verification shell and its child processes, never
in system settings. For installer integration tests, copy the files listed in
`PUBLIC-FILES.txt`, preserving relative paths, into a fresh child directory such
as `.backup-scratch/test-package/`, then run its PowerShell tests. Keep `TEMP`
and `TMP` at the parent scratch directory: installer state must remain outside
the package under test. Node tests run from the real Git checkout.

The package copy and runtime data are regenerable from the public allowlist and
the documented build/test commands. Retain source, deliberate fixtures and the
generated distribution in their normal repository locations. Scratch is ignored
by Git, but its exclusion from backups must be checked separately; this project
does not configure backup software.
