# Changelog

## Unreleased

- Save source code as copied when a name such as `token` or `password` is followed by code instead of a secret: calls, types, `null`, comparisons, `:=`, references and parameters. Single lines such as `token = getTokenFromStore()` and `max_tokens=4096` are no longer dropped. Unquoted secrets in settings, logs and shell assignments stay redacted, and quoted secrets after `:=`, `=>` and type annotations, which were previously missed, are now redacted. Add regressions for both protection options.

- Route bare nameservers and other hostnames with common domain endings to `&URLs`, including a list copied together. Keep the original text and apply the existing secret checks first.

- Simplify setup into choose, review, and install-with-automatic-checking. Start with nothing selected; distinguish installed status from requested changes, describe each command, retain installed shortcuts automatically, and keep presets/maintenance controls under Advanced. Show human-readable results and next steps, gate installation on a current successful review, keep diagnostics secondary, and allow checks to be retried without reinstalling. Request a restart only when the Undo listener is actually added or updated.

- Correct browser-image recovery for the observed text-only automatic capture: do not require URI/HTML formats that CopyQ omitted. Keep current-clipboard image/text/URI and privacy checks, reject a conflicting captured URI, and accept non-PNG image MIME types using CopyQ's PNG conversion. Replace the isolated fixture's assumed companion data with the actual four-format capture and cover both protection variants.

- Recover browser PNGs omitted from CopyQ's automatic capture when the matching image is still on the clipboard. Share the adapter between both protection options, preserve existing image-tab handling, and reject changed or concealed clipboard data. Report `IMAGE_CAPTURE_FAILED` for unreadable images rather than a false secret warning with an expired save action. Add reduced-capture regressions and isolated byte-exact image-storage coverage.

- Preserve image copies with opaque companion labels instead of guessing those labels are passwords. Recognize Qt and native Windows PNG/bitmap formats used by WhatsApp in both protection variants; retain explicit-credential and password-manager protection. Add classifier, notification, and isolated image-storage regressions.

- Use CopyQ's embedded logo for native clickable secret notifications instead of SnoreToast's default image. Share the icon handling across both protection options, clean up the temporary image after delivery, and keep notifications functional if the image is unavailable.

- Preserve Clipboard Router's primary destination when a notification-confirmed save adds an unredacted original. Artifacts, code, large text and URLs stay in their routed tabs; standalone protection and ignored standalone values continue to use main history. No reclassification or frequency counting is performed by the save.

- Retain ordinary initially capitalized words such as Collegiate instead of guessing they are passwords. Exclude bare UUID-shaped values as possible API keys while preserving unlabeled UUIDs inside documents and ordinary URLs. Add core, notification and isolated history-storage regressions.
- Add native Windows click-to-confirm saving for heuristic false positives and redacted mixed text in both Clipboard Router and Secret Protection (Standalone). Reuse CopyQ's bundled SnoreToast in a separate asynchronous action; no additional software, service or URL-handler registration. Dismissal and expiry do nothing; new notices supersede old ones. Save only the still-current matching original, with checks before and after confirmation. Existing redacted entries remain; explicit standalone credentials, concealed and internal/image data stay non-overridable. No original text is retained by the waiting action, no persistent exemption is created, and no frequency counter is updated. Missing-helper errors retain protection and report `SAVE_UNAVAILABLE`; disabled main history refuses saves that require it.
- Explain Clipboard Router as history protection, tab sorting and Frequent indexing, with a feature comparison against the mutually exclusive protection-only alternative. Command names and identities are unchanged.
- Add setup's Uncheck all action without clearing shortcut edits. Recognize the original ID-less Moonlander wrappers during read-only discovery and selective update planning; refuse ambiguous duplicates and preserve unselected native commands.
- Stop treating compact JSON objects/arrays as standalone passwords. Limit generic standalone-password guessing to 10–150 characters while retaining bare-hex, recognized long-credential, embedded-redaction and password-manager protection. Add detector, notification and isolated history-storage regressions.
- Fix Markdown headings and quotations being mistaken for shell prompts and routed into Artifacts.
- Prefer Python highlighting for recognizable Python declarations instead of an incorrect generic lexer guess that can produce monochrome output.
- Resolve the installed Tesseract executable before OCR execution, avoiding CopyQ's stalled short-name launch when Tesseract is absent from PATH. Add a real exported-command regression with bilingual PNG input and PATH deliberately empty.
- Document checkout-based setup and deferring translation; verify selective updates preserve the existing translation command and Moonlander without requiring Azure configuration.
- Check selected dependencies during setup preview and block installation before command mutation when prerequisites are missing, including the Azure helper module and region configuration.
- Let Azure configuration reuse the existing encrypted key without requesting or replacing it; keep normal-user service acceptance separate from file checks.
- Fix setup's Read installed selection → Preview changes shortcut conversion: retain empty, single and multiple shortcut lists without `PROFILE_SHORTCUT_INVALID`.
- Add an inspectable PowerShell 7 / Windows Forms setup assistant with selective command installation, shortcut overrides, nonsecret profiles, preview and installed-definition verification.
- Preserve unrelated native command objects, refuse conflicting shortcuts and drift, and retain private command-only backups with guarded restore receipts. No clipboard-history backups or application upgrades.
- Add deterministic allowlist-based release ZIP packaging and setup guidance; dependency software installation stays explicit and separate.
- Split core features and individual runtime command bodies into focused source files. Generated imports embed only their dependency closure; remove the shared implementation monolith without new runtime dependencies.
- Rename Canonical Dispatcher to Clipboard Router while preserving its stable identity and import filename. Preserve the integrated 18-command inventory and Moonlander exports.
- Add optional Secret Protection (Standalone), excluded from normal bundles, with conflict detection against the integrated router. Document feature boundaries and native command backups.
- Permanently redact recognized credentials inside newly copied documents while leaving the current Windows clipboard unchanged for immediate original paste. History/menu paste uses only the redacted version, without a hidden original or new shortcut.
- Remove original alternate MIME representations from redacted history items, exclude them from frequency counting, and test that trash/undo and later automatic commands cannot recover the original secret.
- Preserve ordinary URL IDs and paths; redact only recognizable credential components. Document heuristic limits, formatting loss, and the separate Windows clipboard-history boundary.
- Check secrets and concealment metadata before image/owner passthrough, including clipboard data without plain text. Ensure notification failures cannot bypass suppression.
- Route standalone HTTP(S), FTP(S), and file URLs directly to `&URLs`, independent of page type or title fetching; recognize private Google Calendar feed capability URLs as sensitive.
- Document first-position dispatcher installation and disabling the redundant `&web` handler. Preserve existing history pending deliberate consolidation.
- Exercise actual automatic-command processing and tab storage in isolated CopyQ tests without modifying the system clipboard.

## 1.1.0 - 2026-07-29

- Added strong technical-artifact routing to a lazy `Artifacts` tab.
- Rebuilt `Frequent` as a whitespace-normalized secondary index across all eligible text destinations, ordered by most recent qualifying copy.
- Added undoable deletion through `(trash)` and local `Ctrl+Z`, including Frequent-counter dismissal and restoration.
- Expanded the public distribution to fifteen canonical and three Moonlander commands.

## 1.0.0 - 2026-07-19

Initial public release.

- Published thirteen general-purpose CopyQ 16 commands and three Moonlander integrations.
- Added sixteen individual imports plus canonical, Moonlander, and complete bundles.
- Removed machine-specific runtime paths in favour of CopyQ environment discovery.
- Added read-only dependency reporting and DPAPI-protected Azure Translator configuration.
- Added deterministic isolated-session export, import verification, privacy gates, and provenance documentation.
