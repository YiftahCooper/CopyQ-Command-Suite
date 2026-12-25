# Command Catalogue

Each file below is a separate import through CopyQ's command dialog (`F6` → **Load Commands**). On GitHub, open its download link and use **Download raw file** to save the INI, not the HTML page. The two undo commands are a pair: install both. Core commands require CopyQ 16. Optional dependencies are called out explicitly.

## Clipboard automation

### Clipboard Router (formerly Canonical Dispatcher)

**The combined automatic history organiser: secret protection + tab sorting +
Frequent indexing.** It runs when you copy, not when you select a menu action.
"Router" refers to choosing a CopyQ tab, not a network connection. Install this
for the integrated workflow; do not also install Secret Protection (Standalone).
Rendering, OCR, translation and Moonlander remain separate commands.

- Download: [commands/individual/canonical-dispatcher.ini](../../commands/individual/canonical-dispatcher.ini)
- Activation: first automatic command, with an empty Format filter, on clipboard changes.
- Behaviour: checks secrets and concealment metadata before image/owner/hidden passthrough. Routes text of at least 5,000 characters to `BIG`, HTTP(S)/FTP(S)/file URLs and bare hostnames with common domain endings to `&URLs`, strong technical blocks to `Artifacts`, and detected source code to `Code`. Links and hostnames can be copied one per line as a single item. Every eligible text copy is counted independently of that primary destination. URL storage requires neither a network request nor HTML.
- Strength: replaces several order-sensitive automatic commands with one deterministic precedence chain and never logs clipboard content. A sixth copy creates a trimmed, text-only secondary entry in `Frequent` while the original stays in its normal tab.
- Limitation: secret detection is deliberately conservative for standalone values and can suppress opaque identifiers. Embedded detection uses recognizable token formats and explicit credential fields, keeping unquoted values that are source code (see [detection limits](../../README.md#detection-limits-and-false-positives)), not arbitrary mixed-case words or document hashes; unfamiliar or encoded credentials can be missed. Existing stored secrets are not retroactively removed. Earlier automatic commands can bypass the guard, so the dispatcher must be first. Disable the legacy `&web` copy command; optional title/icon enrichment must run later and match only standalone HTTP(S) URLs.
- Privacy: whole secrets/concealment metadata are excluded (`SECRET_IGNORED`). Recognized credentials within documents are replaced with `[REDACTED]` in the stored item (`SECRET_REDACTED`). All original alternate formats are dropped for that item, and it is not frequency-counted. Ordinary paste still uses the current Windows clipboard original; selecting from history pastes only the sanitized version. Undo cannot recover removed credentials. Ordinary URL IDs stay intact; explicit credential parameters, embedded URL passwords and private Google Calendar feed tokens are redacted. This does not control other clipboard managers or Windows clipboard history. Frequency state contains at most 4,096 hashes, counts, and recency values rather than copied text.
- Dependencies: CopyQ 16.

Both protection variants offer native Windows **click-to-confirm** notifications
for heuristic exclusions and redacted mixed text. A confirmed save inserts the
still-current original once as ordinary plain text. Clipboard Router preserves
the redacted item's routed destination; ignored standalone values and Secret
Protection (Standalone) use configured main history. Existing redacted entries
remain. Later history paste needs no confirmation;
external copies remain subject to protection. Dismissal and expiry do nothing.
There is no persistent exemption or Frequent count. Explicit standalone
credentials, concealment and internal/image metadata cannot be overridden.
The transport uses CopyQ's bundled SnoreToast, not an additional installation.
See [one-time save, expiry and privacy details](../../README.md#save-an-ignored-item-or-redacted-original-once).

`Artifacts` requires a strong signal: a JSON object/array with at least two entries, a structured multiline PowerShell or shell command, a command transcript, multiple timestamped or level-prefixed log lines, a stack trace/backtrace, a unified diff, or a configuration block with at least three entries that is not source code. A standalone path, `git status`, a one-line PowerShell command, a short identifier, an ordinary URL, normal prose, and normal Markdown prose stay outside `Artifacts`. Bare `#` headings and `>` quotations do not count as shell prompts; transcripts need an unambiguous prompt such as `$` followed by a space and a command, `PS C:\work>`, or `user@host:~#`.

Standalone guessing is limited to 10–150 characters with no whitespace and at least two of lowercase letters, uppercase letters and digits, with existing URL/path/version exceptions. A single uppercase initial followed entirely by lowercase letters (for example, `Collegiate`) does not trigger that guess. This is a shape exemption, not proof that the text is a word or is safe. Bare 32–128-character hexadecimal values and bare UUID-shaped values remain excluded, including harmless identifiers with that shape. Unlabeled UUIDs in documents and ordinary URLs remain intact. JSON objects and arrays bypass only the generic whole-item guess, not embedded credential detection or password-manager concealment metadata. Whitespace-free calls such as `getUser("main")`, single markup elements and numeric settings such as `max_tokens=4096` also bypass the guess unless they contain random-looking text or a credential-like setting name. Recognized credentials longer than 150 characters remain protected. These rules process new clipboard events, not historical entries.

Image-bearing copies bypass only standalone password guessing for their companion text. This covers image MIME types, Qt image data, and native Windows PNG/bitmap formats such as those supplied by WhatsApp. Image bytes and other formats pass to the existing image handler, with no frequency counting, secret warning, or text-only save action for an opaque label. Explicit credentials, embedded credential redaction, and password-manager concealment still take precedence; a plain-text copy of the same label remains subject to normal secret checks. This shared rule applies to both protection variants and does not scan text inside image pixels.

For browser images whose automatic capture contains only the temporary `blob:` address, both variants recover a readable PNG from the current clipboard only when the captured text matches the current text and URI. Captured HTML/URI formats are not required; a captured URI, if present, must also match. Current `image/*` formats and Qt/native image formats are accepted, so the original image need not be a PNG; recovery relies on CopyQ's supported image conversion rather than adding decoders. The system clipboard is not changed, and no URL is fetched. The existing image handler then receives an actual `image/png` format. Recovery refuses changed, concealed, internal, or ordinary text clipboards. If a matching image is unreadable, it is excluded with `IMAGE_CAPTURE_FAILED`, not a misleading secret warning or unusable save action. Non-image attachments are unchanged.

`Code` requires a script's `#!` line, or more lines that look like code than lines that look like sentences or settings. A keyword at the start of a sentence, as in `let me know`, is not code. One to three plain words count for neither side, apart from imports and named types.

When a copy arrives without plain text, both variants take the text from the current clipboard if its HTML is still the same, and otherwise from the captured HTML and link, before any check. The item gains that text and otherwise stays as it was; an image gains none unless its text holds a secret. If the check fails for any reason, the copy is excluded with `SECRET_CHECK_FAILED`.

### Secret Protection (Standalone) — optional alternative

**Secret filtering only, for users who do not want Clipboard Router.** It uses
the same protection rules; it is neither an extra layer nor a missing dependency
of the router. It leaves tab organisation and frequency features to other tools.

- Download: [commands/alternatives/secret-protection.ini](../../commands/alternatives/secret-protection.ini) (not in the standard bundles).
- Activation: first automatic command, with an empty Format filter. Use **instead of**, not alongside, Clipboard Router or Canonical Dispatcher.
- Behaviour: the same standalone-secret exclusion, permanent history redaction and confirmed one-time save action described above. Immediate system-clipboard paste remains unchanged. Automatic processing does not choose a destination tab, access frequency settings or create Frequent entries; later user-installed handlers retain responsibility for routing. The explicit save action writes only to the configured main history tab.
- Strength: install secret protection without adopting the suite's tab organisation or frequency feature. Its export embeds only secret-related helpers.
- Limitation: the same detection and alternate-format limitations apply. An enabled duplicate handler or coexistence with the router fails closed with `SECRET_HANDLER_CONFLICT`; remove the extra command to resume storing copies.
- Privacy: content-free `SECRET_IGNORED`, `SECRET_REDACTED`, `SECRET_REDACTION_FAILED` and `SECRET_CHECK_FAILED` notifications. No copied content is logged.
- Dependencies: CopyQ 16.

### Move to Trash (Undoable)

- Download: [commands/individual/move-to-trash-undoable.ini](../../commands/individual/move-to-trash-undoable.ini)
- Activation: persistent CopyQ script loaded at startup; it has no menu action or shortcut. Install it with Undo Delete and restart CopyQ after importing.
- Behaviour: chains any existing removal handler and copies each removable item, with all MIME formats, into `(trash)` before CopyQ removes it. One removal event is one undo batch. Items at least 30 days old are pruned at startup and before a new deletion.
- Strength: covers whole deletion batches without a timer or background process. If the items cannot be kept, for example because there are more than the trash holds, nothing is deleted and a notification says so.
- Limitation: CopyQ does not report the items it drops when a full tab receives a new one, so those never reach `(trash)`. `Ctrl+Z` restores the latest removal batch, which may come from another command rather than the Delete key. Your configured tab item limit also bounds `(trash)` (110 in the author's setup); importing these commands does not change that preference. Cleanup is lazy, so expired entries can remain until startup or the next deletion.
- Privacy: deleted content remains stored locally in `(trash)`. Delete it again from `(trash)` for immediate permanent removal.
- Dependencies: CopyQ 16.

### Undo Delete

- Download: [commands/individual/undo-delete.ini](../../commands/individual/undo-delete.ini)
- Activation: `Ctrl+Z` while the CopyQ item window is focused, or the item context menu.
- Behaviour: restores the newest trash batch to its source tab and approximate row, preserving MIME formats. Missing source tabs fall back to `&Clipboard`; `NOTHING_TO_UNDO` is shown when no batch exists.
- Strength: deleting from `Frequent` resets qualification, while undo restores its saved count plus copies made after deletion and merges any requalified entry instead of duplicating it. If the tab is full, the items that no longer fit go to the end of `(trash)` as one batch, with a notification, instead of being lost.
- Limitation: requires Move to Trash (Undoable) to have recorded the deletion; it is a local CopyQ shortcut, not a system-wide undo. Deleting the trash copy or allowing it to expire permanently discards its saved Frequent count.
- Privacy: restoration and notifications do not log item content, hashes, or restored text.
- Dependencies: CopyQ 16.

### Remove Background and Text Colors

- Download: [commands/individual/remove-background-and-text-colors.ini](../../commands/individual/remove-background-and-text-colors.ini)
- Activation: automatic for HTML clipboard data; also available in the menu.
- Behaviour: removes `color` and `bgcolor` attributes and inline `color` and `background` declarations inside HTML tags. Text between tags and all other declarations stay as they were.
- Strength: makes copied rich text follow the destination's colours.
- Limitation: intentionally narrow; it is not a complete HTML or CSS sanitizer.
- Privacy: local only.
- Dependencies: CopyQ 16.

## Rendering and extraction

### Render Markdown

- Download: [commands/individual/render-markdown.ini](../../commands/individual/render-markdown.ini)
- Activation: automatic when strong Markdown structure is detected; also available in the menu.
- Behaviour: runs `marked` and adds rendered HTML while preserving the original plain text. An automatic run leaves a copy's own formatting alone, unless it is only an editor's coloured source.
- Strength: headings, fenced code, links, quotations, tables, and multi-item lists render automatically without converting ordinary prose, scripts or settings files with `#` comments.
- Limitation: requires `marked`; failure reports `MARKDOWN_FAILED` and leaves the item unchanged.
- Privacy: local only.
- Dependencies: CopyQ 16 and marked.

### Highlight Code

- Download: [commands/individual/highlight-code.ini](../../commands/individual/highlight-code.ini)
- Activation: context menu on a text item.
- Behaviour: uses Python highlighting for recognizable `def`, `async def`, and `class` declarations ending with a colon; otherwise asks Pygments to detect the language. Adds continuous, wrapped, CopyQ-compatible highlighted HTML.
- Strength: uses a readable monospace layout without the separated beige line backgrounds produced by many CopyQ highlighting snippets.
- Limitation: automatic language guessing is imperfect; failure reports `PYGMENTS_FAILED`.
- Privacy: local only.
- Dependencies: CopyQ 16, Python 3, and Pygments.

### Copy Text in Image

- Download: [commands/individual/copy-text-in-image.ini](../../commands/individual/copy-text-in-image.ini)
- Activation: select a PNG item and use the context menu, or press Meta+Ctrl+T.
- Behaviour: passes the selected PNG directly to Tesseract and copies detected English/Hebrew text. Resolves the executable under `%ProgramFiles%\Tesseract-OCR` first, then checks directories in `PATH`, before launching an existing file.
- Strength: operates on the selected CopyQ image instead of opening a screenshot crosshair or language prompt.
- Limitation: the default language model is `eng+heb`; low-quality images can return no text. Failures use `OCR_NOT_FOUND`, `OCR_NO_PNG`, `OCR_NO_TEXT`, or `OCR_FAILED`. Success replaces the clipboard with text; it does not replace the selected image in the history view.
- Privacy: local only. Azure and a translation subscription are not required.
- Dependencies: CopyQ 16, Tesseract OCR, Tesseract eng, and Tesseract heb.

## Translation

### Translate to English

- Download: [commands/individual/translate-to-english.ini](../../commands/individual/translate-to-english.ini)
- Activation: context menu on a selected text item.
- Behaviour: sends the selected text to Azure Translator, decodes the UTF-8 result, and copies the English translation.
- Strength: works with Hebrew and other Unicode input without opening a browser.
- Limitation: requires local configuration and a working Azure subscription. Static failures include `TRANSLATE_NOT_CONFIGURED`, `TRANSLATE_AUTH_FAILED`, `TRANSLATE_REGION_FAILED`, `TRANSLATE_RATE_LIMITED`, `TRANSLATE_EMPTY`, and `TRANSLATE_FAILED`.
- Privacy: the selected source text is sent to Azure; neither source nor result is logged locally by the helper.
- Dependencies: CopyQ 16, PowerShell 7, and Azure Translator.

## Data and search

### Copy Items as JSON

- Download: [commands/individual/copy-items-as-json.ini](../../commands/individual/copy-items-as-json.ini)
- Activation: context menu on one or more selected items.
- Behaviour: serializes every selected MIME field, using Base64 only for binary data.
- Strength: preserves complete CopyQ item structure for inspection or transfer.
- Limitation: the resulting JSON can contain sensitive clipboard data; handle it accordingly.
- Privacy: local only, but intentionally exposes the selected item content to the clipboard.
- Dependencies: CopyQ 16.

### Paste Items from JSON

- Download: [commands/individual/paste-items-from-json.ini](../../commands/individual/paste-items-from-json.ini)
- Activation: context menu when the clipboard contains a supported JSON object.
- Behaviour: validates the document shape and Base64 fields before creating CopyQ items.
- Strength: refuses malformed or unexpected structures using `JSON_PARSE_INVALID` and `JSON_SHAPE_INVALID`.
- Limitation: only accepts the suite's `copyq_items` format.
- Privacy: local only.
- Dependencies: CopyQ 16.

### Search All Tabs

- Download: [commands/individual/search-all-tabs.ini](../../commands/individual/search-all-tabs.ini)
- Activation: context menu.
- Behaviour: validates a regular expression, searches all tabs except `(trash)`, and copies matches into a fresh `Search` tab, in tab order.
- Strength: searches across the whole CopyQ collection while rejecting invalid patterns with `REGEX_INVALID`.
- Limitation: replaces the previous `Search` tab, holds at most CopyQ's item limit (a notification gives the total) and can be slow on exceptionally large histories.
- Privacy: local only.
- Dependencies: CopyQ 16.

### Copy and Search on Web

- Download: [commands/individual/copy-and-search-on-web.ini](../../commands/individual/copy-and-search-on-web.ini)
- Activation: context menu against selected application text.
- Behaviour: copies the selection, asks whether to use DuckDuckGo or GitHub, and opens the encoded query.
- Strength: offers explicit search-engine choice without occupying a global shortcut. With nothing selected it reports `NOTHING_SELECTED` and restores the clipboard's text, HTML and image.
- Limitation: sends the query to the selected website.
- Privacy: network request to the selected search provider.
- Dependencies: CopyQ 16.

## Text and frequency tools

### To Title Case

- Download: [commands/individual/to-title-case.ini](../../commands/individual/to-title-case.ini)
- Activation: context menu against selected application text.
- Behaviour: applies predictable English title rules, including small words and the `ID`/`TV` forms, then pastes the result.
- Strength: deterministic and faster than manually correcting capitalization. With nothing selected it reports `NOTHING_SELECTED` and restores the clipboard's text, HTML and image.
- Limitation: English-specific rules; no global shortcut is assigned.
- Privacy: local only.
- Dependencies: CopyQ 16.

### Toggle Upper/Lower Case

- Download: [commands/individual/toggle-upper-lower-case.ini](../../commands/individual/toggle-upper-lower-case.ini)
- Activation: context menu against selected application text.
- Behaviour: uppercase text becomes lowercase; all other text becomes uppercase.
- Strength: simple two-state transformation without claiming Moonlander shortcuts. With nothing selected it reports `NOTHING_SELECTED` and restores the clipboard's text, HTML and image.
- Limitation: does not provide sentence/title case.
- Privacy: local only.
- Dependencies: CopyQ 16.

### Show Frequent

- Download: [commands/individual/show-frequent.ini](../../commands/individual/show-frequent.ini)
- Activation: menu or Meta+Shift+F.
- Behaviour: opens the `Frequent` tab menu populated by Clipboard Router.
- Strength: one unambiguous global shortcut for a most-recently-used index of text copied at least six times across normal history, URLs, `BIG`, `Artifacts`, and `Code`.
- Limitation: useful only when Clipboard Router is installed and frequency promotion has occurred.
- Privacy: local only; frequency counters do not store copied text. Leading/trailing whitespace variants share one counter and the indexed form is trimmed.
- Dependencies: CopyQ 16.

## Moonlander selected-text tools

Install [Moonlander Custom Config](https://github.com/YiftahCooper/Moonlander-Custom-Config) before these commands. Its scripts and `Moonlander.Reselect.exe` live under `%LOCALAPPDATA%\MoonlanderTextTools`; this repository provides only the CopyQ wrappers.

### Moonlander: Smart Title Case

- Download: [commands/individual/moonlander-smart-title-case.ini](../../commands/individual/moonlander-smart-title-case.ini)
- Activation: F13 or context menu against selected text.
- Behaviour: uses the companion transaction to apply smart title casing and restore the prior clipboard safely.
- Strength: selected-text transformation with clipboard restoration and caret handling.
- Limitation: selected text and the Moonlander companion runtime are required.
- Privacy: local only.
- Dependencies: CopyQ 16 and Moonlander Custom Config.

### Moonlander: Cycle Case

- Download: [commands/individual/moonlander-cycle-case.ini](../../commands/individual/moonlander-cycle-case.ini)
- Activation: F19 or context menu against selected text.
- Behaviour: cycles lower/upper case and reselects the result using the companion helper.
- Strength: preserves the Moonlander multi-line and reselection workflow.
- Limitation: selected text and the Moonlander companion runtime are required.
- Privacy: local only.
- Dependencies: CopyQ 16 and Moonlander Custom Config.

### Moonlander: Transplant Hebrew-English

- Download: [commands/individual/moonlander-transplant-hebrew-english.ini](../../commands/individual/moonlander-transplant-hebrew-english.ini)
- Activation: F22 or context menu against selected text.
- Behaviour: maps characters according to the physical Hebrew/English keyboard positions through the companion transaction.
- Strength: repairs text typed under the wrong keyboard layout without retyping it.
- Limitation: selected text and the Moonlander companion runtime are required.
- Privacy: local only.
- Dependencies: CopyQ 16 and Moonlander Custom Config.
