# CopyQ Setup

CopyQ Setup installs and updates the commands of this suite in CopyQ. It is a
PowerShell 7 script with a window, and you can read all of its source. It is not
an MSI, does not run in the background, and does not back up your clipboard
history. It needs no Node.js, npm or Pester.

## Before you open it

- Windows and **CopyQ 16.0.0**. If it is not running, Setup offers to start it. Setup looks
  for `copyq.exe` in PATH, then in `Program Files\CopyQ`, then in the per-user
  folder `%LOCALAPPDATA%\Programs\CopyQ`.
- [PowerShell 7.2 or newer](https://github.com/PowerShell/PowerShell), available as `pwsh.exe`.
- The complete folder: an extracted ZIP or a Git clone. Do not run Setup from
  inside the ZIP.
- Do not run as administrator. Setup refuses an elevated session.
- Windows may mark a downloaded script as untrusted. Review its source first. If
  Windows blocks the ZIP, use its Properties > Unblock before extracting, where
  available. The launcher does not change execution policy or disable security.
  Respect restrictions your organisation manages.

The ZIP is unsigned. A published SHA-256 helps check that a file matches the
release, but is not a publisher signature. Download only from the intended
repository. Setup has no telemetry.

## Install or update

Double-click **CopyQ-Setup.cmd**. A console opens too; leave it open until you are
done.

| You want to | Do this |
|---|---|
| Update everything you have | Press the blue button, **Update all … commands** |
| Install or update some commands | Tick them, then press the blue button |
| Start from scratch | **More → Tick the essentials**, then press the blue button |
| Clear the ticks | **Untick all**. Nothing is uninstalled |
| See what changed most recently | **Sort by → Last updated, newest first**, or click the **Last updated** heading |

Setup then asks one question that names every change: what is installed, updated or
removed, what is included because your choice needs it, and how many other commands
stay as they are. After you agree, it saves a backup, installs, reads the commands
back from CopyQ and checks them. The message at the top says how it went.

If it asks you to restart CopyQ, exit CopyQ completely and start it again. Undo
works only after that. Setup never closes CopyQ.

### What the Status column means

- **Up to date**: CopyQ has the same command as this folder.
- **Update available**: installing it again would change it. Usually this folder has
  a newer version. It can also mean that you edited the command in CopyQ; updating
  replaces your edits, but keeps your shortcuts. **Clipboard Router** and **Secret
  Protection (Standalone)** also show it when they are not first in CopyQ's list.
- **Not installed**: CopyQ does not have it.
- **Not checked**: Setup could not read your commands, usually because CopyQ is not
  running. The blue button then says **Start CopyQ**.
- **No longer in the suite**: it came from this suite, which has since dropped it.
  **Update all** removes it, and so does ticking it. Nothing removes it silently.
- **switched off**: you disabled it in CopyQ. An update leaves it off.
- **Needs …**: a tool is missing. **Update all** leaves such a command out. See
  [Tools for some commands](#tools-for-some-commands).

### Good to know

- Commands you do not tick stay installed and unchanged, and so do commands that are
  not from this suite.
- Undo Delete and Move to Trash (Undoable) come together. Show Frequent includes
  Clipboard Router.
- A global shortcut you switched off stays off when the command is updated. One
  exception for whole commands: if you replace the active protection command by one
  that is switched off, the new one is switched on, so that you are not left without
  protection.
- The three original Moonlander commands without suite IDs are recognized by their
  exact names, shortcuts and code. Updating one replaces it instead of adding a
  second copy. Modified ones are not adopted.

## Check for updates

**Check for updates** does two things:

1. It reads the commands in CopyQ again and compares them with this folder.
2. It downloads one small public file, [updates.json](../manifest/updates.json), from
   this repository and compares its date with yours. Nothing about you, your PC or your
   commands is sent, apart from what any web request reveals, such as your IP address.
   Setup never does this by itself.

If GitHub has a newer version, the message names what changed and the button becomes
**Get the new version**:

- **Git clone:** Setup gets it from this repository with `git pull --ff-only` and opens
  again. If you changed files here, or are on another branch, Git may refuse, and the
  folder stays as it was.
- **ZIP copy:** your browser downloads the new ZIP. Extract it and open
  `CopyQ-Setup.cmd` in the new folder.

Getting the new version changes only the files in the folder. Your commands in CopyQ
change when you press the blue button.

## Which protection command?

- **Clipboard Router** keeps secrets out of saved history, sorts copied text into tabs
  and builds the Frequent list. The name is about tabs, not networking.
- **Secret Protection (Standalone)** only keeps secrets out of saved history.

Use one, not both. If you install one while you have the other, Setup removes the other
and says so in its question. Both include the notification that lets you save an ignored
item once; it uses `snoretoast.exe`, which comes with CopyQ. See the
[comparison](../README.md#clipboard-router-or-secret-protection-standalone) and the
[save-once rules](../README.md#save-an-ignored-item-or-redacted-original-once).

## Shortcuts

Updates keep the shortcuts you have. To change one, use **More → Change shortcuts**, click
it in the list and type a new one, such as `Ctrl+Shift+T`. The command is then ticked, and
the blue button saves the change. Leave the box empty for no shortcut, and put a semicolon
between several. **Shortcut in CopyQ** works in CopyQ's window; **Shortcut anywhere** works in
every program. `Win` is the Windows key, which CopyQ calls `Meta`.

## Save your choices for another PC

**More → Save my choices** saves which commands you ticked, or all your installed suite
commands if none is ticked, with their shortcuts. **More → Load saved choices** ticks them
again. The file holds no commands, keys or clipboard items. Choices that name a command
this version does not have are refused; ones that name a dropped command load without it.

For your complete personal set, including your own and community commands, use CopyQ
**F6 → select all → Save Commands**, and store that file privately: a command can contain a
personal path or a password.

## Undo, and when something goes wrong

**More → Undo the last installation** puts back the commands you had before it. It works
only while CopyQ still has exactly the commands that installation left. If you changed
commands since, Setup refuses instead of overwriting them. Restart CopyQ if Undo Delete was
among the changes.

If a check after an installation could not finish, **More → Check the last installation
again** repeats only the check. **More → Technical details** has the exact reason for a
problem.

Each installation that changes something creates a private folder under
`%LOCALAPPDATA%\CopyQCommandSuite\setup` with `before.ini` (your previous commands),
`candidate.ini` (the new ones) and `receipt.json`. These can contain your own command
code, so keep them private. To put commands back by hand, load `before.ini` in CopyQ with
**F6 → Load Commands**, after removing the ones it replaces.

The receipt's `result` says how far an installation got:

- `prepared`: the backup is saved; an interruption may have come before or after the change.
- `installed`: CopyQ gave back exactly the planned commands.
- `failed`: the receipt also says whether your previous commands were restored, untouched,
  left alone because something else changed them, or could not be confirmed.
- `restored`: the previous commands are back.

Each request to CopyQ waits at most 20 seconds for CopyQ to accept it and 20 more for the
answer.

## What the check proves

Setup checks that the commands in CopyQ are the planned ones, that your other commands are
unchanged, that the text checks inside the commands work on harmless fixed samples, and
that the needed tools are present. It does not copy or paste anything, press your
shortcuts, or prove that every tool works in every application. Try the commands you use
with text or images that do not matter.

## Tools for some commands

Setup does not install other software.

| Feature | Official source / requirement |
|---|---|
| CopyQ | [CopyQ releases](https://github.com/hluk/CopyQ/releases); this package targets 16.0.0 |
| Markdown | [marked](https://github.com/markedjs/marked), Node.js and its CLI (`marked.cmd`) |
| Highlighting | [Python](https://www.python.org/downloads/windows/) and [Pygments](https://pygments.org/) in the interpreter used by `py -3` or `python.exe` |
| OCR | [Tesseract installation guidance](https://tesseract-ocr.github.io/tessdoc/Installation.html), including `eng` and `heb` data |
| Moonlander | [Moonlander Custom Config](https://github.com/YiftahCooper/Moonlander-Custom-Config) |

After installing one, press **Check for updates** and the command can be installed.

## Without the window

`scripts/Setup-CopyQ.ps1` has the same steps as separate modes, for scripts: `-Mode
ExportProfile`, `Preview`, `Install` and `Verify` use a file of saved choices
(`-ProfilePath`), and `Restore` uses a receipt (`-ReceiptPath`). `Install` and `Restore` need
`-ConfirmInstall`.

## Build a distributable ZIP

Maintainers can run `scripts/Build-SetupPackage.ps1` in PowerShell 7.2 or newer. It packages
exactly `PUBLIC-FILES.txt`, including source, licence, docs and generated INIs,
with stable ZIP timestamps and a SHA-256 sidecar. Output goes into ignored `dist/`.
It does not commit, push or create a GitHub release. The package tests extract a
fresh ZIP and verify inventory and command discovery without Node at runtime.
