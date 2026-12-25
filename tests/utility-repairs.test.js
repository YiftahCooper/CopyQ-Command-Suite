"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const vm = require("node:vm");
const test = require("node:test");

const Core = require("../src/core-node");
const { buildCandidate } = require("../src/commands");

function command(identity) {
  return buildCandidate().commands.find((item) => item.internalId === identity);
}

function pythonLauncher() {
  for (const candidate of [
    { file: "py.exe", prefix: ["-3"] },
    { file: "python.exe", prefix: [] },
  ]) {
    const probe = spawnSync(candidate.file, candidate.prefix.concat(["--version"]), { encoding: "utf8" });
    if (probe.status === 0) return candidate;
  }
  throw new Error("Python 3 launcher is unavailable");
}

test("Markdown detection accepts strong structures and rejects ordinary text", () => {
  assert.equal(typeof Core.isMarkdown, "function");
  const positives = [
    "# Heading\n\nBody",
    "```js\nconst answer = 42;\n```",
    "Read [the guide](https://example.test/guide).",
    "> quoted text",
    "| Name | Value |\n| --- | ---: |\n| one | 1 |",
    "- first item\n- second item",
    "# Heading\r\n\r\nBody",
    "## Section\nBody",
  ];
  const negatives = [
    "ordinary prose in one sentence",
    "https://example.test/path",
    "one-line - with a hyphen",
    "const answer = 42;\nconsole.log(answer);",
    "#!/bin/bash\n# Install\n\nnpm install",
    "# Install the tools\nnpm install tools",
    "# Settings\nx = load()\n\n# Output\nprint(x)",
    "a | b | c\nd | e | f",
  ];
  for (const value of positives) assert.equal(Core.isMarkdown(value), true, value);
  for (const value of negatives) assert.equal(Core.isMarkdown(value), false, value);
});

test("Render Markdown is automatic but preserves plain text and only adds HTML", () => {
  const markdown = command("canonical.markdown-render");
  assert.equal(markdown.automatic, true);
  assert.equal(markdown.inMenu, true);
  assert.equal(markdown.input, "text/plain");
  assert.match(markdown.cmd, /CopyQCore\.isMarkdown/);
  assert.match(markdown.cmd, /setData\(mimeHtml/);
  assert.doesNotMatch(markdown.cmd, /setData\(mimeText/);
  assert.doesNotMatch(markdown.cmd, /copy\(/);
});

test("OCR reads the selected PNG directly and uses bilingual Tesseract without UI", () => {
  const ocr = command("canonical.ocr");
  assert.equal(ocr.input, "image/png");
  assert.match(ocr.cmd, /selectedItemsData\(\)/);
  assert.match(ocr.cmd, /item\['image\/png'\]/);
  assert.doesNotMatch(ocr.cmd, /screenshotSelect/);
  assert.doesNotMatch(ocr.cmd, /dialog\(/);
  assert.match(ocr.cmd, /'stdin', 'stdout', '-l', 'eng\+heb'/);
  assert.match(ocr.cmd, /env\('ProgramFiles'\)/);
  assert.match(ocr.cmd, /tesseract\.exe/);
  assert.match(ocr.cmd, /copy\(mimeText, text\)/);
  assert.match(ocr.cmd, /OCR_NO_PNG/);
  assert.match(ocr.cmd, /OCR_FAILED/);
  assert.match(ocr.cmd, /OCR_NO_TEXT/);
});

test("Highlight Code emits Qt-compatible continuous code markup", () => {
  const highlight = command("canonical.pygments-highlight");
  assert.match(highlight.cmd, /py\.exe/);
  assert.match(highlight.cmd, /python\.exe/);
  assert.match(highlight.cmd, /HtmlFormatter\(noclasses=True, nowrap=True, style="xcode"\)/);
  assert.match(highlight.cmd, /white-space: pre-wrap/);
  assert.match(highlight.cmd, /font-family: Consolas/);
  assert.match(highlight.cmd, /font-size: 14px/);
  assert.match(highlight.cmd, /cellpadding=/);
  assert.match(highlight.cmd, /bgcolor=/);
  assert.match(highlight.cmd, /<font color=/);
  assert.doesNotMatch(highlight.cmd, /Cascadia Code/);
  assert.doesNotMatch(highlight.cmd, /overflow-wrap|word-break|border-radius|line-height/);
  assert.match(highlight.cmd, /PYGMENTS_FAILED/);
});

test("the embedded Pygments renderer executes and wraps a long source line", () => {
  const highlight = command("canonical.pygments-highlight");
  const embedded = /var script = '([^']+)'/.exec(highlight.cmd);
  assert.ok(embedded, "embedded Python renderer is missing");
  const pythonScript = embedded[1].replace(/\\n/g, "\n");
  const source = `const value = "${"x".repeat(300)}";`;
  const launcher = pythonLauncher();
  const result = spawnSync(launcher.file, launcher.prefix.concat(["-c", pythonScript]), {
    input: source,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^<table width="100%" border="0" cellspacing="0" cellpadding="8" bgcolor="#ffffff">/);
  assert.match(result.stdout, /<td bgcolor="#ffffff"><pre style="[^"]*font-family: Consolas;[^"]*white-space: pre-wrap/);
  assert.match(result.stdout, /<font color="#[0-9A-Fa-f]{3,6}">/);
  assert.doesNotMatch(result.stdout, /<div|<span style=|line-height|background:/);
  assert.equal((result.stdout.match(/<pre\b/g) || []).length, 1);
  assert.equal((result.stdout.match(/<\/pre>/g) || []).length, 1);
});

test("Translate to English calls the private helper and copies only its result", () => {
  const translate = command("canonical.translate-en");
  assert.equal(translate.automatic, false);
  assert.match(translate.cmd, /selectedItemsData\(\)/);
  assert.match(translate.cmd, /pwsh\.exe/);
  assert.match(translate.cmd, /env\('ProgramFiles'\)/);
  assert.match(translate.cmd, /env\('LOCALAPPDATA'\)/);
  assert.match(translate.cmd, /CopyQCommandSuite/);
  assert.match(translate.cmd, /Invoke-CopyQAzureTranslation\.ps1/);
  assert.match(translate.cmd, /toBase64\(/);
  assert.match(translate.cmd, /fromBase64\(/);
  assert.doesNotMatch(translate.cmd, /null, text\)/);
  assert.match(translate.cmd, /'-NoLogo', '-NoProfile', '-NonInteractive', '-File'/);
  assert.match(translate.cmd, /copy\(mimeText, translated\)/);
  assert.match(translate.cmd, /TRANSLATE_NOT_CONFIGURED/);
  assert.match(translate.cmd, /TRANSLATE_AUTH_FAILED/);
  assert.match(translate.cmd, /TRANSLATE_REGION_FAILED/);
  assert.match(translate.cmd, /TRANSLATE_RATE_LIMITED/);
  assert.match(translate.cmd, /TRANSLATE_FAILED/);
  assert.match(translate.cmd, /TRANSLATE_EMPTY/);
  assert.doesNotMatch(translate.cmd, /translate\.google|open\(/i);
});

test("recognizable Python definitions receive syntax colours even when generic guessing chooses scdoc", () => {
  const cmd = command("canonical.pygments-highlight").cmd;
  const python = /var script = '([^']+)'/.exec(cmd)[1].replace(/\\n/g, "\n");
  const input = 'def copyq_check(name):\n    message = "This deliberately long line checks that highlighted code wraps inside the CopyQ window instead of extending beyond its visible edge and becoming difficult to read."\n    print(f"Hello, {name}!")\n    return message\n\ncopyq_check("world")';
  const launcher = pythonLauncher();
  const result = spawnSync(launcher.file, launcher.prefix.concat(["-c", python]), {input, encoding:"utf8"});
  assert.equal(result.status, 0, result.stderr);
  const colours = [...result.stdout.matchAll(/<font color="(#[0-9A-Fa-f]+)">/g)].map(m => m[1]);
  assert.ok(new Set(colours).size >= 3, "Python keywords, strings and names must not all be monochrome");
});

test("all canonical commands are free of machine-local and checkout paths", () => {
  const serialized = JSON.stringify(buildCandidate());
  assert.doesNotMatch(serialized, /[A-Z]:\\\\Users\\\\/i);
  assert.doesNotMatch(serialized, /Programming\\\\CopyQ/i);
  assert.match(command("canonical.markdown-render").cmd, /env\('APPDATA'\)/);
});

// Runs a real command body with stand-ins for the CopyQ functions it uses.
function run(identity, functions) {
  const stop = {}; const calls = { notices: [], executed: [] };
  const context = Object.assign({
    mimeText: "text/plain", mimeHtml: "text/html", mimeOutputTab: "output", str: String, env: (name) => "C:\\" + name,
    notification: (...args) => calls.notices.push(args.join(" ")), abort: () => { throw stop; },
    toBase64: (text) => Buffer.from(String(text)).toString("base64"), fromBase64: (text) => Buffer.from(text, "base64").toString(),
    selectedItemsData: () => [], input: () => "shalom",
  }, functions(calls));
  try { vm.runInNewContext(command(identity).cmd.replace(/^copyq:\s*/, ""), context); } catch (error) { if (error !== stop) throw error; }
  return calls;
}

test("a shortcut pressed with nothing selected gives the clipboard back", () => {
  for (const identity of ["canonical.smart-title", "canonical.toggle-case", "canonical.copy-and-search"]) {
    for (const failure of ["throws", "false"]) {
      const before = { "text/plain": "kept text", "text/html": "<b>kept text</b>", 'application/x-qt-windows-mime;value="ExcludeClipboardContentFromMonitorProcessing"': "1" };
      let current = { ...before, 'application/x-qt-windows-mime;value="PNG"': "native picture" };
      const calls = run(identity, () => ({
        clipboard: (format = "text/plain") => (format === "?" ? Object.keys(current).join("\n") + "\n" : format === "image/png" ? "converted picture" : current[format] || ""),
        copy: (item) => {
          if (item) { current = { ...item }; return true; }
          current = { "application/x-copyq-invalid": "invalid" };
          if (failure === "throws") throw new Error("Failed to copy to clipboard!");
          return false;
        },
        paste: () => assert.fail("nothing to paste"), menuItems: () => assert.fail("nothing to search for"), open: () => assert.fail("nothing to open"),
      }));
      assert.deepEqual(current, { ...before, "image/png": "converted picture" });
      assert.match(calls.notices.join(), /NOTHING_SELECTED/);
    }
  }
});

test("Title Case still copies, changes and pastes a selection", () => {
  let current = "old"; let pasted;
  run("canonical.smart-title", () => ({
    clipboard: (format) => (format === "?" ? "text/plain\n" : current),
    copy: (value) => { current = value === undefined ? "a tale of two cities" : value; return true; }, paste: () => { pasted = current; },
  }));
  assert.equal(pasted, "A Tale of Two Cities");
});

test("Render Markdown keeps a page's own formatting but replaces an editor's coloured source", () => {
  const page = '<html><body><!--StartFragment--><h1>Title</h1><p>Body</p>';
  const editor = '<meta charset="utf-8"><div style="color: #ccc;font-family: Consolas;white-space: pre;"><div># Title</div></div>';
  for (const [html, output, rendered] of [[page, "Main", false], [editor, "Main", true], ["", "Main", true], [page, "", true]]) {
    const values = { "text/plain": "# Title\n\nBody", "text/html": html, output };
    run("canonical.markdown-render", () => ({
      data: (format) => values[format] || "", setData: (format, value) => { values[format] = value; }, execute: () => ({ exit_code: 0, stdout: "rendered" }),
    }));
    assert.equal(values["text/html"], rendered ? "rendered" : html);
  }
});

test("Translate and Render Markdown try a second program only when the first is missing", () => {
  for (const identity of ["canonical.translate-en", "canonical.markdown-render"]) {
    for (const [first, expected] of [[() => ({ exit_code: 1, stderr: "TRANSLATE_RATE_LIMITED", stdout: "" }), 1], [() => null, 2], [() => { throw new Error("not found"); }, 2]]) {
      const calls = run(identity, (log) => ({
        data: (format) => (format === "text/plain" ? "# Title" : ""), setData: () => {}, copy: () => {},
        execute: (...args) => { log.executed.push(args[0]); return log.executed.length === 1 ? first() : { exit_code: 0, stdout: "aGVsbG8=" }; },
      }));
      assert.equal(calls.executed.length, expected);
      if (expected === 1) assert.match(calls.notices.join(), /TRANSLATE_RATE_LIMITED|MARKDOWN_FAILED/);
    }
  }
});

test("colour removal changes tags only and keeps whole declarations", () => {
  for (const [html, expected] of [
    ['<p>Set color="red" or style="color:red" here</p>', '<p>Set color="red" or style="color:red" here</p>'],
    ['<td BGCOLOR=#fff width=5>x</td>', "<td width=5>x</td>"],
    ['<p title="a > b color=red" style="COLOR:red">x</p>', '<p title="a > b color=red">x</p>'],
    ['<p style="font-family:&quot;Segoe UI&quot;,Arial;color:#222;margin:0">x</p>', '<p style="font-family:&quot;Segoe UI&quot;,Arial;margin:0">x</p>'],
    ["<p style='background-image:url(data:image/png;base64,AAAA);background:#fff'>x</p>", "<p style='background-image:url(data:image/png;base64,AAAA)'>x</p>"],
    ['<p data-color="red" style="border-color:red">x</p>', '<p data-color="red" style="border-color:red">x</p>'],
  ]) assert.equal(Core.sanitizeHtml(html), expected);
});

test("HTML becomes the text a person would have copied", () => {
  for (const [html, expected] of [
    ["<html><head><style>p{color:red}</style><title>T</title></head><body><!--StartFragment--><p>One</p>\r\n<p>Two<br>Three</p></body></html>", "One\nTwo\nThree"],
    ['<pre>a = 1\n\n  b = &quot;2&quot;</pre>', 'a = 1\n\n  b = "2"'],
    ["<table><tr><td>a</td><td>b</td></tr></table>", "a\tb"],
    ["5 &lt; 6 &amp;amp; caf&#233; &#x1F600; &nbsp;&unknown;", "5 < 6 &amp; caf\u00E9 \u{1F600}  &unknown;"],
    ['<img src="a.png" alt="x > y">', ""],
    ["<ul><li>Fruit<ul><li>Apples</li></ul></li></ul>", "Fruit\nApples"],
    ["<div>Monday<div>Tuesday</div></div><p>a<p>b<hr>c", "Monday\nTuesday\na\nb\nc"],
    ["<label>Access key</label> <button>Copy</button><dl><dt>User<dd>sam</dl>", "Access key\nCopy\nUser\nsam"],
    ['<div style="white-space: pre;"><div>a = 1</div><div><br></div><div>  b</div></div>', "a = 1\n\n  b"],
    ["<b>bo</b>ld <span>wo</span><span>rd</span>", "bold word"],
  ]) assert.equal(Core.htmlToText(html), expected);
});

test("Title Case handles quotes, brackets and names shared with JavaScript", () => {
  assert.equal(Core.titleCase('"hello" (world) constructor of \u201Cthings\u201D'), '"Hello" (World) Constructor of \u201CThings\u201D');
});
