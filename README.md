# CopyQ Command Suite

Make your clipboard easier to use: keep logs and code out of the way, find text you copy often, recover deleted items, read text from images, and keep detected secrets out of saved history.

This is a collection of optional commands for [CopyQ](https://github.com/hluk/CopyQ), a clipboard manager that remembers what you copy. It is made for **Windows and CopyQ 16**. Choose the commands you want; you do not need to install everything.

There are **17 commands**, available separately or in bundles, plus a secret-protection-only alternative. They work on your PC; only the web search sends the text you selected to the website you choose.

- [Install with the setup assistant](#install-with-the-setup-assistant)
- [Install commands manually](#install-commands-manually)
- [What each command does](#what-each-command-does)
- [How secret protection works](#how-secret-protection-works)
- [Extra software for optional features](#extra-software-for-optional-features)
- [Credits](#credits-and-license)

## Install with the setup assistant

**The setup assistant is optional.** It installs and updates the commands for you, keeps your shortcuts, and can undo what it did. You can also [import the same commands by hand](#install-commands-manually). The commands do not need the assistant afterward.

You need **CopyQ 16.0.0** running and [PowerShell 7.2 or newer](https://github.com/PowerShell/PowerShell). Run setup from your normal Windows account, not as administrator.

1. Download this repository with GitHub's **Code → Download ZIP** and extract it, or clone it with Git. Keep the folder together.
2. Double-click **[CopyQ-Setup.cmd](CopyQ-Setup.cmd)**. The top of the window says where you stand, for example **2 updates are ready**, and the list shows every command, what it does, how to use it, whether it is up to date, and when it was last updated.
3. **To update everything you have**, press the blue button. **To pick commands**, tick them first: the button then installs or updates only those. Nothing is ticked when the window opens. New here? **More → Tick the essentials** selects the router, the undo pair and Show Frequent.
4. Setup says exactly what it will change and asks once. It then saves a backup, installs, and checks the result by itself.
5. Follow the message at the top if it asks you to restart CopyQ, then try the commands you use. Setup cannot test real copying and pasting.

**Unticked commands stay as they are.** Unticking never removes anything.

### Check for updates

**Check for updates** compares the commands in your CopyQ with the files on your PC, and asks GitHub whether there is a newer version. If there is, the button becomes **Get the new version**: a Git clone is updated in place and Setup opens again; for a ZIP copy your browser downloads the new ZIP. Your installed commands change only when you then press the blue button.

**Sort by → Last updated, newest first** shows the commands that changed most recently. The date and time change only when the command itself changed.

If a command is dropped from the suite, it is listed as **No longer in the suite**, and updating everything removes it from CopyQ. Only commands that came from this suite can be listed there.

### Why the assistant is designed to be safe

Its safeguards are visible in the source:

- **Ordinary user access:** the [launcher](CopyQ-Setup.cmd) runs the local PowerShell script, and the [setup script](scripts/Setup-CopyQ.ps1) refuses administrator mode. It does not bypass PowerShell's execution policy.
- **It goes online only when you ask:** **Check for updates** downloads one small public file from this repository and sends nothing about you or your commands. The other online actions are **Get the new version**, **Help** and **What changed**.
- **You approve the changes:** the question before an installation names every command that is added, updated or removed. The [command planner](scripts/setup/command-plan.js) preserves all your other commands.
- **A backup before changes, a check afterward:** the [installation code](modules/CopyQ.Setup.psm1) saves the old command definitions first, stops if they changed since you were asked, then reads the installed definitions back. **More → Undo the last installation** brings the old ones back, and refuses if that would overwrite later edits.
- **No access to your clipboard history:** the [CopyQ bridge](scripts/setup/bridge.js) reads and writes command definitions, not clipboard items. Setup does not change your CopyQ preferences or add a startup service.

The [installer tests](tests/setup-host.Tests.ps1) exercise installation, repeat installation, preservation of unrelated commands, undo, and refusal to overwrite later edits. Installed commands still perform their own documented actions, for example sorting new copies or cleaning expired trash.

Setup does not install CopyQ or other software, and it does not back up clipboard history. Its private command backups are stored under `%LOCALAPPDATA%\CopyQCommandSuite\setup`. For a complete personal backup including your own and community commands, use CopyQ's **F6 → select all → Save Commands** and keep that file privately.

See the [setup and recovery guide](docs/SETUP.md) for shortcuts, saved choices, troubleshooting, and recovery.

## Install commands manually

Manual imports need CopyQ 16. Commands without extra dependencies do not need PowerShell, Node.js, or the setup assistant.

1. Pick an individual command from the links [below](#what-each-command-does), or choose a bundle:

   | Bundle | Contents |
   |---|---|
   | [General tools](commands/bundles/canonical.ini) | All 14 general-purpose commands, including the optional OCR and rendering tools. |
   | [Moonlander tools](commands/bundles/moonlander.ini) | The three selected-text commands for the companion Moonlander setup. |
   | [Everything](commands/bundles/all.ini) | All 17 commands. |

2. On the command file's GitHub page, choose **Download raw file**. Save the `.ini` file itself, not the webpage.
3. Open CopyQ and press **F6**. Choose **Load Commands**, select the downloaded file, review the imported commands, and apply.
4. Put **Clipboard Router** or **Secret Protection (Standalone)** first in the command list, before other automatic commands. Choose one protection option, not both.
5. If you imported **Move to Trash (Undoable)**, also import **Undo Delete**, then exit CopyQ completely and restart it.
6. Install any extra software needed by your chosen commands and try them on disposable text or images.

For an update, save your current commands first, then **replace the old version of the selected command**. Loading a file can append a second copy: remove the old command and check the order before applying. Avoid importing a whole bundle over an existing setup unless you intend to replace its matching commands yourself. The setup assistant handles these updates for you.

Older installations call Clipboard Router **Canonical Dispatcher**. It is the same command; the download filename remains `canonical-dispatcher.ini` for compatibility.

## What each command does

Commands marked **automatic** run when you copy. Most others appear when you right-click a suitable item in CopyQ. The basic case-changing and web-search tools act on text selected in another application; the Moonlander tools are designed for that selected-text workflow too.

On Windows, **Meta** in CopyQ's shortcut settings means the **Windows key**.

### Clipboard Router or Secret Protection (Standalone)?

**Clipboard Router** is the automatic clipboard organizer. It protects saved history from detected secrets, puts different kinds of text into suitable tabs, and builds the `Frequent` list. “Router” means choosing a clipboard tab; it does not mean a network connection.

**Secret Protection (Standalone)** provides the same secret protection on its own. Choose it if you want to keep your current tab organization and do not want sorting or copy counting.

| What you want | Choose |
|---|---|
| Secret protection, automatic sorting, and a Frequent list | [Clipboard Router](commands/individual/canonical-dispatcher.ini) |
| Secret protection without changing how text is organized | [Secret Protection (Standalone)](commands/alternatives/secret-protection.ini) |

Use **one**. The router already includes protection, so the standalone option normally stays **Not installed**. Enabling both stops normal processing with `SECRET_HANDLER_CONFLICT` until you remove the extra handler.

OCR, rendering, and undo are separate commands you can add as needed.

#### Where Clipboard Router puts things

| Copied content | Saved in |
|---|---|
| Text of 5,000 characters or more | `BIG` |
| Web, FTP, or file URLs, or bare hostnames with common endings such as `.com` and `.org`, with nothing else in the copy | `&URLs` |
| Structured JSON, logs, stack traces, command transcripts, multiline operational commands, diffs, or configuration blocks | `Artifacts` |
| Source code, from a single line such as `token = getTokenFromStore()` to a whole file | `Code` |
| Ordinary text, Markdown prose, a single path, or a short command such as `git status` | Your normal clipboard tab |

These categories use recognizable patterns, so classification can occasionally be imperfect. Text counts as code when more of its lines look like code than like sentences or settings. For example, a JSON object needs at least two properties to qualify as an artifact. Markdown headings and quotations alone do not make a document an artifact. URLs are saved without visiting the address. Images retain their existing handling; this suite does not include a separate image-tab organizer.

Image copies, including WhatsApp's PNG/bitmap clipboard formats, keep their image data even if an accompanying label looks like a random password. Password guessing applies to text copies. Explicit credentials and password-manager instructions to hide clipboard data are still checked.

Some browser apps expose an image's temporary `blob:` address before CopyQ captures its pixels—even without capturing its HTML or URI format. Both protection options recover the image from the still-current matching clipboard, so your existing image-tab command can save it. This accepts genuine image clipboard formats, not just pictures originally saved as `.png`: PNG is the normalized history format, and recovery depends on CopyQ being able to read the image. It needs no extra software and does not change what you paste. If the image cannot be recovered, `IMAGE_CAPTURE_FAILED` reports that problem instead of incorrectly calling the image a secret. Non-image files and attachments are not converted.

If you have an older **Copy URL (web address) to other tab** command that creates `&web`, disable it when using the router: it duplicates URL storage. The community **Tab for URLs with Title and Icon** command can run afterward if you want it, but it visits copied addresses. See the [catalogue](docs/commands/COMMANDS.md) for its filter and ordering.

#### How Frequent works

Copy the same eligible text **six times**, and the router adds a second copy to `Frequent`. The original stays in its usual tab, whether that is normal history, URLs, Code, Artifacts, or BIG. Later copies move the Frequent entry to the top without adding duplicates.

Leading and trailing spaces are ignored when counting: `hello there` and ` hello there ` share a count. The Frequent entry uses trimmed text; the original item keeps its spacing. Secrets, redacted documents, images, and CopyQ's internal items are not counted. Counter settings store hashes and counts rather than copies of your text.

Deleting an entry from Frequent dismisses it: it needs six fresh copies to return. Undoing that deletion restores its previous count and adds any copies made since deletion.

### Recover deleted items

**[Move to Trash (Undoable)](commands/individual/move-to-trash-undoable.ini)** — automatic after a CopyQ restart. Deleted items go to `(trash)` with their text, images, formatting, and other stored data intact. There is no separate menu action for this command.

**[Undo Delete](commands/individual/undo-delete.ini)** — press **Ctrl+Z inside CopyQ**, or use its item menu, to restore the latest removal batch to its original tab and position. It restores a deleted Frequent entry's saved count too. Install both undo commands together.

Trash is cleaned at startup and before another deletion: entries at least **30 days old** are permanently removed. Your CopyQ tab item limit can remove them sooner. To permanently delete something immediately, delete it again from `(trash)`.

Only deletions go to the trash. When a full tab makes room for a new copy, CopyQ drops the oldest item without telling the commands, so Undo cannot bring that one back. Undo itself never loses an item this way: if the tab is full, the items that no longer fit go to the end of the trash, and a notification says how many.

### Make copied text easier to read

**[Remove Background and Text Colors](commands/individual/remove-background-and-text-colors.ini)** — automatic for copied HTML, and also available in the menu. Removes inline color styling so copied rich text can use the destination's colors. It changes only the formatting, never the text, even if that text contains HTML code; it is not a general HTML security filter.

**[Render Markdown](commands/individual/render-markdown.ini)** — automatically displays recognizable Markdown as formatted text: headings, lists, links, tables, quotations, and fenced code. Text copied with its own formatting, such as from a web page, keeps that formatting. You can also run it manually from the item menu. The original plain text remains available. Requires **marked**.

**[Highlight Code](commands/individual/highlight-code.ini)** — select a text item and run it from the item menu to add colored syntax highlighting, a monospace font, and wrapping for long lines. It recognizes common Python declarations and otherwise guesses the language, so ambiguous snippets may get the wrong colors. Requires **Python 3 and Pygments**.

### Get text from an image

**[Copy Text in Image](commands/individual/copy-text-in-image.ini)** — select a **PNG image** in CopyQ, then run the command from its right-click menu or press **Win+Ctrl+T**. It reads English and Hebrew text from that image and puts the result on the clipboard, ready to paste. The original image stays in history.

This uses **Tesseract OCR on your PC**. It does not need an account or an internet connection, and it does not open a screenshot-selection crosshair. Small, blurry, or stylized text can be misread.

### Move and find clipboard items

**[Copy Items as JSON](commands/individual/copy-items-as-json.ini)** — select one or more CopyQ items and run it from the item menu. Copies them as JSON, including their text, formatting, images, and other data. Useful for transferring selected items or inspecting what an item contains. The exported JSON can include private content.

**[Paste Items from JSON](commands/individual/paste-items-from-json.ini)** — rebuilds CopyQ items from JSON produced by **Copy Items as JSON**. It checks the format before importing. It is for this collection's item-export format, not arbitrary JSON from a website.

**[Search All Tabs](commands/individual/search-all-tabs.ini)** — asks for a search pattern and gathers matching items from all tabs except the trash into `Search`. Enter a plain word or a regular expression for a more precise match. It replaces the previous Search results each time; the source items remain in their original tabs. If there are more matches than a tab can hold, a notification says how many are shown.

**[Show Frequent](commands/individual/show-frequent.ini)** — opens the Frequent menu. Use the menu command or **Win+Shift+F**. Clipboard Router must be installed to populate the list automatically.

**[Copy and Search on Web](commands/individual/copy-and-search-on-web.ini)** — copies text selected in another application, lets you choose **DuckDuckGo or GitHub**, then opens a search for it. The chosen website receives the search text. No global shortcut is assigned by default.

### Change capitalization

**[To Title Case](commands/individual/to-title-case.ini)** — changes selected text in another application into an English-style title and pastes it back. For example, `a guide to clipboard tools` becomes `A Guide to Clipboard Tools`. Small connecting words stay lowercase where appropriate. It does not remember or restore the original capitalization.

**[Toggle Upper/Lower Case](commands/individual/toggle-upper-lower-case.ini)** — changes selected text to uppercase; if it is already entirely uppercase, changes it to lowercase. It pastes the result back into the application. These basic text tools have no global shortcuts assigned by default.

### Moonlander selected-text tools

These use the separate **[Moonlander Custom Config](https://github.com/YiftahCooper/Moonlander-Custom-Config)** project. Install that companion first: it supplies the scripts and helper that transform selected text, handle reselection, and restore the previous clipboard. The commands here connect to it.

| Command | Default shortcut | What it does |
|---|---|---|
| [Moonlander: Smart Title Case](commands/individual/moonlander-smart-title-case.ini) | **F13** | Applies smart title capitalization to selected text. |
| [Moonlander: Cycle Case](commands/individual/moonlander-cycle-case.ini) | **F19** | Cycles selected text between lower and upper case and reselects the result. |
| [Moonlander: Transplant Hebrew-English](commands/individual/moonlander-transplant-hebrew-english.ini) | **F22** | Repairs text typed with the wrong Hebrew/English keyboard layout. It maps the keys you pressed; it does not translate the meaning. |

The companion runtime is expected under `%LOCALAPPDATA%\MoonlanderTextTools`. Keep F13, F19, and F22 free of conflicting CopyQ shortcuts.

## How secret protection works

Both protection options check new copies before saving them to CopyQ history.

- **A detected secret on its own:** it is left out of history, with a `SECRET_IGNORED` notification.
- **Text containing a recognized secret:** the text is saved with that part replaced by `[REDACTED]`, with a `SECRET_REDACTED` notification.
- **Text with nothing detected:** it is saved normally, without a secret notification.
- **A copy that cannot be checked:** if the check itself fails, the copy is left out of history, with a `SECRET_CHECK_FAILED` notification.

Sometimes CopyQ receives only the formatted version of a copy, because another program was using the clipboard at that moment. The text is then taken from the clipboard or from the formatted version, and checked like any other.

For example, a block containing `"api_key":"..."` can be saved with the key redacted while an ordinary `"fixtureId":"..."` value stays intact. Source code such as `const token = getToken();` or `password: string;` names a credential without containing one, so it is saved as copied. Password-manager instructions to hide a copied value are also respected.

### Original paste versus redacted paste

**Pasting straight after copying uses the original Windows clipboard.** Secret protection changes what CopyQ saves, not the clipboard you just copied.

Selecting the redacted entry in CopyQ pastes the redacted version instead. Once you copy something else, the old secret cannot be recovered from that entry. CopyQ does not keep a hidden original. Redacted history keeps only sanitized text and any formatting freshly generated from it; original HTML and other formats are discarded so they cannot retain a secret behind the visible text.

### Save an ignored item or redacted original once

Sometimes an ordinary identifier looks like a secret. Eligible ignored items and redacted text show a **clickable Windows notification with the CopyQ icon**.

1. While the same original is still on the clipboard, click the notification's main body.
2. Confirm that you want to save the original **without redaction**.
3. It is added to history as a normal plain-text item. You can select and paste it later without confirming again.

With Clipboard Router, the original of a redacted block goes to the same destination as its redacted copy. Ignored standalone values and the standalone protection option save into main history. The redacted entry remains alongside the saved original.

This saves the item **once**. It does not permanently exempt that value: a later external copy is checked again, and the manual save does not contribute to Frequent. The already-saved item remains in history.

Closing or ignoring the notification does nothing. Copying something else invalidates the action; old Notification Centre entries and a CopyQ restart cannot recover it. Certain exclusions cannot be overridden, including password-manager concealment and recognized standalone credentials such as provider-prefixed API keys. A mixed block containing such a key can still offer a confirmed save of its original.

The clickable notification uses **SnoreToast**, already bundled with official Windows CopyQ. No extra notification software or icon download is required. It works independently of CopyQ's notification-style preference. A newer actionable notification invalidates the previous save action. If the helper is unavailable, filtering still works but reports `SAVE_UNAVAILABLE` without a save action.

### Detection limits and false positives

Secret detection uses patterns, not knowledge of which values really grant access. It can miss unfamiliar secrets or mistake an identifier for one.

Bare UUIDs and hexadecimal strings of 32–128 characters are treated as possible keys and excluded, except for strings of exactly 40, the length of a Git commit ID. A few services issue keys of that same shape, and those are saved too. A password-shaped standalone string of **10–150 characters**, with no spaces and a mix of letter cases or digits, can also be excluded. Ordinary words such as `Collegiate`, paths, version numbers, and file names with a common ending, such as `Report2024.pdf`, have exceptions. The length limit applies to password guessing; recognized token formats and labelled secrets can be longer.

Inside larger documents, UUIDs and hashes are kept unless they appear in a recognized credential field or format. Normal URLs are also kept, including random-looking IDs. Recognizable URL credentials—such as a password in the address, an `api_key` or `access_token` parameter, or a private Google Calendar feed token—are redacted. A redacted link may no longer work.

After a name such as `password`, `token` or `api_key`:

- **A value in quotes** is always redacted, including harmless text such as `password: "Enter your password"`. Comparisons such as `token === "abc"` are left alone.
- **A value without quotes** is kept when it is clearly code: a call, a type, `null`, a lookup such as `config.auth.token`, or a reference such as `$TOKEN`.
- **A plain word that could be either**, such as `password: letmein`, is kept only when most of the copied text looks like code. In settings files, logs, notes, shell assignments and lines copied alone, it is redacted.

A real password that looks like an ordinary word or variable name can therefore remain in saved code. Random-looking values are still redacted there, though an occasional letters-only one can pass for a name.

Protection applies to **new copies**. It does not clean old history, trash, exports, or backups, and it does not control Windows clipboard history or other clipboard managers. A confirmed unredacted save has the same lifetime as any other stored item and can enter trash or backups. To remove a sensitive stored item immediately, delete it from its tab and from `(trash)` too.

See the [command catalogue](docs/commands/COMMANDS.md) for exact rules, failure messages, and limitations.

## Extra software for optional features

Only install the dependencies for the commands you want.

| Feature | What you need |
|---|---|
| Core sorting, protection, undo, search, and text tools | CopyQ 16. Official Windows CopyQ includes the notification helper. |
| Setup assistant | PowerShell 7.2 or newer. No Node.js or Pester needed. |
| Markdown rendering | [Node.js](https://nodejs.org/) and the [marked](https://github.com/markedjs/marked) command-line tool. |
| Code highlighting | [Python 3](https://www.python.org/downloads/windows/) with [Pygments](https://pygments.org/). |
| Image text recognition | [Tesseract OCR](https://tesseract-ocr.github.io/tessdoc/Installation.html), including English (`eng`) and Hebrew (`heb`) language data. |
| Moonlander commands | [Moonlander Custom Config](https://github.com/YiftahCooper/Moonlander-Custom-Config). |

If Node.js or Python is already installed, these are the usual commands to add the corresponding tool:

```powershell
npm install -g marked
python -m pip install Pygments
```

Run the command for the feature you want in your normal terminal. Pygments must be installed in the Python interpreter used by `py -3` or `python.exe`. OCR looks for Tesseract in its standard Program Files location or on `PATH`.

From the repository folder, this optional report checks the installed tools without changing anything:

```powershell
pwsh -NoProfile -File .\scripts\Test-Dependencies.ps1
```

## Credits and license

This collection builds on **CopyQ**, created and maintained by **Lukáš Holecek (`hluk`) and its contributors**, and ideas from the official [CopyQ commands repository](https://github.com/hluk/copyq-commands).

Distributed commands are original work or independent rewrites. In particular, the undo pair was inspired by `hluk`'s [Undoable Move to Trash](https://github.com/hluk/copyq-commands/blob/master/commands/undoable-move-to-trash.ini). Other community commands used alongside this setup are linked to their original sources rather than copied here.

The [credits page](docs/CREDITS.md) lists original command links, known contributors, notification tooling, and the Moonlander companion. This repository is licensed under **GPL-3.0-only**; see [LICENSE](LICENSE).

## For contributors

Each command has its own source file. The ready-to-import `.ini` files include the code they need, so installed core commands do not depend on this checkout. External tools and the Moonlander companion are still needed for their respective features.

Normal users can use the committed command files without building anything. To build or test changes, see the [architecture and contribution guide](docs/ARCHITECTURE.md). Builds require Windows, CopyQ **16.0.0**, PowerShell 7, Node.js with npm, and the documented test dependencies, including Pester **3.4.0** for PowerShell tests. Use the [documented scratch layout](docs/ARCHITECTURE.md#disposable-verification-storage) for disposable verification files.

Further reading: [command catalogue](docs/commands/COMMANDS.md) · [setup and recovery](docs/SETUP.md) · [credits](docs/CREDITS.md) · [architecture](docs/ARCHITECTURE.md) · [changelog](CHANGELOG.md).
