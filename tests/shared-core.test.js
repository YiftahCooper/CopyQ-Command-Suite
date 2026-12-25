"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const { bundleCore, moduleNames } = require("../src/bundle-core");
const sharedSource = bundleCore(moduleNames);
const Core = vm.runInNewContext(sharedSource + "\nCopyQCore;", {});
const { buildCandidate, buildSecretProtection } = require("../src/commands");

function dispatcher() { return buildCandidate().commands.find((entry) => entry.internalId === "canonical.dispatcher"); }

function browserImageCapture(command, options = {}) {
  const blob = 'blob:https://example.test/123e4567-e89b-42d3-a456-426614174000';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1sAAAAASUVORK5CYII=', 'base64');
  const nativePng = 'application/x-qt-windows-mime;value="PNG"';
  const values = options.minimalCapture ? {
    'application/x-copyq-current-tab': '&Clipboard',
    'application/x-copyq-output-tab': '&Clipboard',
    'application/x-copyq-owner-window-title': 'Synthetic browser window',
    'text/plain': blob,
  } : { 'text/plain': blob, 'text/uri-list': blob, 'text/html': '<img src="' + blob + '">' };
  if (options.mismatchedCapturedUri) values['text/uri-list'] = 'blob:https://example.test/other';
  if (options.concealedEvent) values['application/x-copyq-secret'] = '1';
  const currentFormats = options.textClipboard ? ['text/plain', 'text/uri-list'] : options.imageFormatOnly ? [options.imageFormatOnly, 'text/uri-list'] : [nativePng, 'application/x-qt-image', 'text/html', 'text/uri-list'];
  if (options.concealedClipboard) currentFormats.push('application/x-copyq-secret');
  let currentText = options.stale ? 'replacement clipboard value' : blob;
  let imageReads = 0; let ignored = false;
  const notices = []; const actions = []; const stop = {}; const settings = {};
  const context = {
    commands: () => [command], dataFormats: () => Object.keys(values), data: (format) => values[format] || '',
    str: String, mimeText: 'text/plain', mimeHtml: 'text/html', mimeUriList: 'text/uri-list', mimeOwner: 'owner', mimeHidden: 'hidden', mimeOutputTab: 'output',
    clipboard: (format) => {
      if (format === '?') return currentFormats.join('\n') + '\n';
      if (format === 'text/plain' || format === 'text/uri-list') return currentText;
      imageReads += 1;
      if (options.changedDuringRead) currentText = 'replacement clipboard value';
      return options.badPng || (options.convertedOnly && format === nativePng) ? Buffer.from('not a PNG') : png;
    },
    toBase64: (bytes) => Buffer.from(bytes).toString('base64'),
    setData: (format, value) => { if (options.writeFails) return false; values[format] = value; return true; },
    removeData: () => assert.fail('image capture must preserve companion formats'),
    notification: (...args) => notices.push(args), ignore: () => { ignored = true; }, abort: () => { throw stop; },
    action: (code) => actions.push(code), sha256sum: () => 'a'.repeat(64),
    settings: (key, value) => { assert.notEqual(key, 'frequent_usage_counts_v3'); if (value !== undefined) settings[key] = value; return settings[key] || ''; },
    copy: () => assert.fail('history capture must not replace the Windows clipboard'),
  };
  try { vm.runInNewContext(command.cmd.replace(/^copyq:\s*/, ''), context); } catch (e) { if (e !== stop) throw e; }
  return { values, png, blob, imageReads, ignored, notices, actions };
}

test('both protection variants recover a browser PNG omitted from CopyQ automatic-command data', () => {
  for (const command of [dispatcher(), buildSecretProtection()]) {
    for (const options of [{}, { convertedOnly: true }]) {
      const result = browserImageCapture(command, options);
      assert.equal(result.ignored, false);
      assert.deepEqual(result.values['image/png'], result.png);
      assert.equal(result.values['text/plain'], result.blob);
      assert.equal(result.values['text/uri-list'], result.blob);
      assert.equal(result.values['text/html'], '<img src="' + result.blob + '">');
      assert.deepEqual(result.notices, []);
      assert.deepEqual(result.actions, []);
    }
  }
});

test('both protection variants recover the observed text-only WhatsApp capture without inventing URI or HTML data', () => {
  for (const command of [dispatcher(), buildSecretProtection()]) {
    for (const convertedOnly of [false, true]) {
      const result = browserImageCapture(command, { minimalCapture: true, convertedOnly });
      assert.equal(result.ignored, false);
      assert.deepEqual(result.values['image/png'], result.png);
      assert.equal(result.values['text/plain'], result.blob);
      assert.equal(result.values['text/uri-list'], undefined);
      assert.equal(result.values['text/html'], undefined);
      assert.equal(result.values['application/x-copyq-owner-window-title'], 'Synthetic browser window');
      assert.deepEqual(result.notices, []);
      assert.deepEqual(result.actions, []);
    }
  }
});

test('browser image recovery accepts non-PNG image MIME types when CopyQ can convert their pixels', () => {
  for (const command of [dispatcher(), buildSecretProtection()]) {
    for (const imageFormatOnly of ['image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/tiff', 'image/svg+xml']) {
      const result = browserImageCapture(command, { minimalCapture: true, convertedOnly: true, imageFormatOnly });
      assert.equal(result.ignored, false, imageFormatOnly);
      assert.deepEqual(result.values['image/png'], result.png);
      assert.deepEqual(result.notices, []);
      assert.deepEqual(result.actions, []);
    }
  }
});

test('browser image recovery refuses stale text-only or concealed clipboard data', () => {
  for (const command of [dispatcher(), buildSecretProtection()]) {
    for (const options of [{ stale: true }, { textClipboard: true }, { concealedEvent: true }, { concealedClipboard: true }, { changedDuringRead: true }, { mismatchedCapturedUri: true }, { minimalCapture: true, stale: true }, { minimalCapture: true, textClipboard: true }, { minimalCapture: true, concealedEvent: true }, { minimalCapture: true, concealedClipboard: true }]) {
      const result = browserImageCapture(command, options);
      assert.equal(result.values['image/png'], undefined);
      assert.equal(result.ignored, true);
      if (!options.changedDuringRead) assert.equal(result.imageReads, 0);
    }
  }
});

test('failed browser image recovery reports capture failure rather than a false secret warning', () => {
  for (const command of [dispatcher(), buildSecretProtection()]) {
    for (const options of [{ badPng: true }, { writeFails: true }, { changedDuringRead: true }]) {
      const result = browserImageCapture(command, options);
      assert.equal(result.ignored, true);
      assert.equal(result.values['image/png'], undefined);
      assert.equal(result.notices.some((notice) => notice.includes('IMAGE_CAPTURE_FAILED')), true);
      assert.equal(JSON.stringify(result.notices).includes('SECRET_IGNORED'), false);
      assert.equal(JSON.stringify(result.notices).includes(result.blob), false);
      assert.deepEqual(result.actions, []);
    }
  }
});

// CopyQ reads each format separately, and plain text can come back empty while
// another program holds the clipboard.
function htmlOnlyCapture(command, html, options = {}) {
  const values = Object.assign({ "text/html": html, output: "Main" }, options.formats);
  const live = options.live || {};
  const notices = []; const stop = {}; let ignored = false;
  const context = {
    commands: () => [command], dataFormats: () => Object.keys(values), data: (format) => values[format] || "",
    str: String, mimeText: "text/plain", mimeHtml: "text/html", mimeUriList: "text/uri-list", mimeOwner: "owner", mimeHidden: "hidden", mimeOutputTab: "output",
    clipboard: (format) => { if (options.busy) throw new Error("clipboard is busy"); return live[format] || ""; },
    setData: (format, value) => { if (options.writeFails) return false; values[format] = value; return true; },
    removeData: (format) => { delete values[format]; }, settings: () => "", notification: (...args) => notices.push(args.join(" ")),
    ignore: () => { ignored = true; }, abort: () => { throw stop; }, copy: () => assert.fail("must not write the clipboard"),
  };
  const source = command.cmd.replace(/^copyq:\s*/, "").replace("var formats = dataFormats();", (options.prelude || "") + "$&");
  try { vm.runInNewContext(source, context); } catch (error) { if (error !== stop) throw error; }
  return { values, ignored, notices: notices.join("\n") };
}

test("a copy captured without its plain text is still checked by both protection variants", () => {
  const line = 'const apiKey = "abc123def456ghi789";';
  const html = '<meta charset="utf-8"><pre style="color:#000"><code><span>const</span> apiKey = <span>&quot;abc123def456ghi789&quot;</span>;</code></pre>';
  for (const command of [dispatcher(), buildSecretProtection()]) {
    for (const options of [{ live: { "text/html": html, "text/plain": line } }, { live: { "text/html": "newer copy", "text/plain": "newer copy" } }, { busy: true }, {}]) {
      const result = htmlOnlyCapture(command, html, options);
      assert.equal(result.ignored, false);
      assert.equal(result.values["text/plain"], 'const apiKey = "[REDACTED]";');
      assert.equal(result.values["text/html"], undefined);
      assert.match(result.notices, /SECRET_REDACTED/);
      if (command.internalId === "canonical.dispatcher") assert.equal(result.values.output, "Code");
    }
    const lone = htmlOnlyCapture(command, "<b>ghp_" + "a".repeat(36) + "</b>");
    assert.equal(lone.ignored, true);
    assert.match(lone.notices, /SECRET_IGNORED/);
    assert.equal(htmlOnlyCapture(command, html, { writeFails: true }).ignored, true);
    const link = htmlOnlyCapture(command, "", { formats: { "text/uri-list": "https://example.test/?access_token=abc123def456\r\n" } });
    assert.equal(link.values["text/plain"], "https://example.test/?access_token=[REDACTED]");
    assert.equal(link.values["text/uri-list"], undefined);
    const titled = htmlOnlyCapture(command, '<a href="https://example.test/?access_token=abc123def456">Open report</a>', { formats: { "text/uri-list": "https://example.test/?access_token=abc123def456" } });
    assert.equal(titled.values["text/plain"], "Open report\nhttps://example.test/?access_token=[REDACTED]");
    assert.deepEqual([titled.values["text/html"], titled.values["text/uri-list"]], [undefined, undefined]);
    for (const block of ["Your key<pre>KEY</pre>", "<ul><li>API key<ul><li>KEY</li></ul></li></ul>", "<label>Token</label><div>KEY</div>"]) {
      assert.match(htmlOnlyCapture(command, block.replace("KEY", "ghp_" + "a".repeat(36))).values["text/plain"], /\n\[REDACTED\]$/);
    }
    const picture = htmlOnlyCapture(command, "<p>Use ghp_" + "a".repeat(36) + " now</p>", { formats: { "image/png": "png" } });
    assert.equal(picture.values["text/plain"], "Use [REDACTED] now");
    const file = htmlOnlyCapture(command, "", { formats: { "text/uri-list": "file:///D:/notes.txt" } });
    assert.deepEqual([file.ignored, file.values["text/plain"], file.values["text/uri-list"]], [false, undefined, "file:///D:/notes.txt"]);
  }
});

test("harmless copies captured without plain text keep their formatting and gain readable text", () => {
  for (const command of [dispatcher(), buildSecretProtection()]) {
    const html = "<p>Lunch at <b>noon</b> &amp; coffee</p>";
    const result = htmlOnlyCapture(command, html);
    assert.equal(result.ignored, false);
    assert.equal(result.values["text/html"], html);
    assert.equal(result.values["text/plain"], "Lunch at noon & coffee");
    assert.equal(result.notices, "");
    const image = htmlOnlyCapture(command, '<figure><img src="https://example.test/a.png"><figcaption>View</figcaption></figure>', { formats: { "image/png": "png", "text/uri-list": "https://example.test/a.png" } });
    assert.equal(image.ignored, false);
    assert.equal(image.values["text/plain"], undefined);
    assert.equal(htmlOnlyCapture(command, html, { formats: { "Clipboard Viewer Ignore": "1" } }).ignored, true);
  }
});

test("a copy is left out, with a notice, when the check itself fails", () => {
  for (const command of [dispatcher(), buildSecretProtection()]) {
    const broken = "CopyQCore.route = CopyQCore.inspectClipboard = function () { throw new Error('broken'); };";
    for (const formats of [{}, { "text/plain": "ordinary text" }]) {
      const result = htmlOnlyCapture(command, "<p>ordinary text</p>", { prelude: broken, formats });
      assert.equal(result.ignored, true);
      assert.match(result.notices, /SECRET_CHECK_FAILED/);
    }
  }
});

test("dispatcher suppresses a secret even if the notification backend throws", () => {
  let ignored = false;
  const stop = new Error("stopped");
  const context = {
    commands: () => [dispatcher()],
    dataFormats: () => ["text/plain"], data: () => "ghp_abcdefghijklmnopqrstuvwxyz1234567890",
    str: String, mimeText: "text/plain", mimeOwner: "owner", mimeHidden: "hidden",
    notification: () => { throw new Error("notification backend unavailable"); },
    ignore: () => { ignored = true; }, abort: () => { throw stop; },
  };
  try { vm.runInNewContext(dispatcher().cmd.replace(/^copyq:\s*/, ""), context); } catch (_) {}
  assert.equal(ignored, true);
});

test("dispatcher suppresses conceal metadata even without plain text", () => {
  let ignored = false;
  const context = {
    commands: () => [dispatcher()],
    dataFormats: () => ["image/png", "Clipboard Viewer Ignore"], data: () => "",
    str: String, mimeText: "text/plain", mimeHtml: "text/html", mimeOwner: "owner", mimeHidden: "hidden",
    notification: () => {}, ignore: () => { ignored = true; }, abort: () => { throw new Error("stopped"); },
  };
  try { vm.runInNewContext(dispatcher().cmd.replace(/^copyq:\s*/, ""), context); } catch (_) {}
  assert.equal(ignored, true);
});
function runtimeOnly(command) { const boundary = "\n}());\n"; return command.slice(command.indexOf(boundary) + boundary.length); }

test("dispatcher removes alternate secret formats but never writes the system clipboard or frequency state", () => {
  const raw = "Use ghp_" + "a".repeat(36) + " for this request";
  const event = { "text/plain": raw, "text/html": raw, "text/rtf": raw, "custom/private": raw, "application/x-copyq-output-tab": "Test" };
  const notices = [];
  const context = {
    commands: () => [dispatcher()],
    dataFormats: () => Object.keys(event), data: (format) => event[format] || "", str: String,
    mimeText: "text/plain", mimeOwner: "owner", mimeHidden: "hidden", mimeOutputTab: "application/x-copyq-output-tab",
    removeData: (format) => { delete event[format]; }, setData: (format, value) => { event[format] = value; return true; },
    notification: (...args) => notices.push(args), abort: () => { throw new Error("stopped"); },
    copy: () => assert.fail("must not replace Windows clipboard"), settings: () => assert.fail("must not count redacted content"),
    ignore: () => assert.fail("successful redaction must retain safe history"),
  };
  vm.runInNewContext(dispatcher().cmd.replace(/^copyq:\s*/, ""), context);
  assert.deepEqual(event, { "text/plain": "Use [REDACTED] for this request", "application/x-copyq-output-tab": "Test" });
  assert.equal(JSON.stringify(notices).includes(raw), false);
  assert.match(JSON.stringify(notices), /SECRET_REDACTED/);
});

test("failed redaction suppresses the item even if error notification fails", () => {
  let ignored = false;
  const context = {
    commands: () => [dispatcher()],
    dataFormats: () => ["text/plain", "text/html"], data: () => "Use ghp_" + "a".repeat(36), str: String,
    mimeText: "text/plain", mimeOwner: "owner", mimeHidden: "hidden", mimeOutputTab: "output",
    removeData: () => { throw new Error("format removal failed"); },
    notification: () => { throw new Error("notice failed"); }, ignore: () => { ignored = true; },
    abort: () => { throw new Error("stop"); },
  };
  try { vm.runInNewContext(dispatcher().cmd.replace(/^copyq:\s*/, ""), context); } catch (_) {}
  assert.equal(ignored, true);
});

test("the generated dispatcher embeds its dependency closure in ES5", () => {
  assert.equal(dispatcher().cmd.includes(bundleCore(["routing", "frequency", "html"])), true);
  assert.equal(typeof Core.route, "function");
  assert.equal(/(?:^|[;{}]\s*)(?:const|let)\s/.test(sharedSource), false);
});

test("dispatcher gives a content-free notification before ignoring a secret", () => {
  const events = []; const raw = 'ghp_' + 'a'.repeat(36); const stop = {};
  const context = {
    commands: () => [dispatcher()], dataFormats: () => ['text/plain'], data: () => raw,
    str: String, mimeText: 'text/plain', mimeOwner: 'owner', mimeHidden: 'hidden',
    notification: (...args) => events.push(args), ignore: () => events.push('ignored'), abort: () => { throw stop; },
  };
  try { vm.runInNewContext(dispatcher().cmd.replace(/^copyq:\s*/, ''), context); } catch (e) { if (e !== stop) throw e; }
  assert.ok(events[0].includes('SECRET_IGNORED'));
  assert.equal(events[1], 'ignored');
  assert.ok(!JSON.stringify(events).includes(raw));
});

test("shared core trims frequency identity while preserving conservative secret detection", () => {
  assert.equal(Core.isHighConfidenceSecret("  DB_PASSWORD=abcdefghijklmnopqrstuvwxyz012345  ", []), true);
  assert.equal(Core.isHighConfidenceSecret("glpat-abcdefghijklmnopqrstuvwxyz012345", []), true);
  assert.equal(Core.isHighConfidenceSecret("npm_abcdefghijklmnopqrstuvwxyz012345", []), true);
  assert.equal(Core.isHighConfidenceSecret("pypi-abcdefghijklmnopqrstuvwxyz012345", []), true);
  assert.equal(Core.isHighConfidenceSecret("ordinary-ID-ABC123", []), true);
  assert.equal(Core.isHighConfidenceSecret("https://example.test/path", []), false);
  assert.equal(Core.isHighConfidenceSecret("0123456789abcdef0123456789abcdef", []), true);
  assert.equal(Core.isHighConfidenceSecret("abcdef0123456789".repeat(4), []), true);
  assert.equal(Core.isHighConfidenceSecret("OpaqueSecret123456", []), true);
  assert.equal(Core.isHighConfidenceSecret("550e8400-e29b-41d4-a716-446655440000", []), true);
  assert.equal(Core.isHighConfidenceSecret("D:\\work\\CopyQ-16.0.0", []), false);
  assert.equal(Core.isHighConfidenceSecret("/srv/copyq/CopyQ-16.0.0", []), false);
  assert.equal(Core.isHighConfidenceSecret("v16.0.0-beta.1", []), false);
  assert.equal(Core.isHighConfidenceSecret("COPYQ-1234", []), false);
  assert.equal(Core.isHighConfidenceSecret("anything", ["Clipboard Viewer Ignore"]), true);
  assert.equal(Core.isHighConfidenceSecret("anything", ["x-kde-passwordManagerHint"]), true);
  assert.equal(Core.isHighConfidenceSecret("anything", ["nspasteboard concealed"]), true);
  const legacy = {}; legacy[Core.legacyKiloHash("same")] = 2;
  const v2 = { version: 2, counters: {}, clock: 0 };
  v2.counters[Core.v2HashesFor("same").key] = { count: 3, lastUsed: 1 };
  const result = Core.recordFrequency({ version: 3, counters: {}, clock: 0 }, v2, legacy, " same ");
  assert.equal(result.result.count, 6);
  assert.equal(result.result.canonicalText, "same");
  assert.equal(result.state.counters[Core.hashesFor("same").key].count, 6);
  const exactNext = Core.recordFrequency(result.state, v2, legacy, "same ");
  assert.equal(exactNext.result.count, 7);
  assert.equal(JSON.stringify(exactNext.state).includes("same"), false);
  assert.equal(v2.counters[Core.v2HashesFor("same").key].count, 3);
  assert.equal(legacy[Core.legacyKiloHash("same")], 2);
});

test("shared routing preserves owner-window metadata but ignores only actual owner/hidden/secret metadata", () => {
  const ownedWindow = Core.route({ text: "ordinary", formats: ["application/x-copyq-owner-window-title"], state: { version: 2, counters: {}, clock: 0 }, legacy: {} });
  assert.equal(ownedWindow.action, "default");
  assert.equal(ownedWindow.frequencyEligible, true);
  assert.equal(Core.route({ text: "ordinary", formats: ["application/x-copyq-owner"], mimeOwner: "application/x-copyq-owner" }).action, "passthrough");
  assert.equal(Core.route({ text: "ordinary", formats: ["application/x-copyq-hidden"], mimeHidden: "application/x-copyq-hidden" }).action, "passthrough");
  assert.equal(Core.route({ text: "ordinary", formats: ["mimeSecret"] }).action, "ignored");
});

test("shared utility helpers expose concrete semantics", () => {
  assert.equal(Core.isMarkdown("# Heading"), true);
  assert.equal(Core.isMarkdown("ordinary prose"), false);
  assert.equal(Core.titleCase("the id and tv guide"), "The ID and TV Guide");
  assert.equal(Core.validateJsonImport("not json").ok, false);
  assert.equal(Core.validateJsonImport('{"copyq_items":[]}').ok, true);
  assert.equal(Core.validateJsonImport('{"copyq_items":[{"text/plain":{"base64":42}}]}').reason, "JSON_SHAPE_INVALID");
  assert.equal(Core.validateJsonImport('{"copyq_items":["not-an-item"]}').reason, "JSON_SHAPE_INVALID");
  assert.equal(Core.validateRegex("[").ok, false);
  assert.equal(Core.validateRegex("ok").ok, true);
  assert.equal(Core.isCode("const value = 1;"), true);
  assert.equal(Core.isCode("let value = 1;"), true);
  assert.equal(
    Core.sanitizeHtml('<p style="color:red;font-size:12px;background-color:#fff">Hello</p>'),
    '<p style="font-size:12px">Hello</p>',
  );
  assert.equal(Core.sanitizeHtml('<font color="red" face="Arial">Hello</font>'), '<font face="Arial">Hello</font>');
  assert.equal(Core.toggleCase("Mixed Case"), "MIXED CASE");
  assert.equal(Core.toggleCase("UPPER"), "upper");
});

test("candidate usability fields remain explicit", () => {
  const commands = buildCandidate().commands;
  const byId = new Map(commands.map((entry) => [entry.internalId, entry]));
  assert.equal(byId.get("canonical.ocr").globalShortcuts[0], "meta+ctrl+t");
  assert.equal(byId.get("canonical.show-frequent").globalShortcuts[0], "meta+shift+f");
  assert.deepEqual(byId.get("canonical.copy-and-search").globalShortcuts, []);
  assert.equal(byId.get("canonical.dispatcher").inMenu, false);
  assert.equal(byId.get("canonical.undoable-delete-listener").isScript, true);
  assert.deepEqual(byId.get("canonical.undoable-delete-listener").shortcuts, []);
  assert.equal(byId.get("canonical.undo-delete").inMenu, true);
  assert.deepEqual(byId.get("canonical.undo-delete").shortcuts, ["ctrl+z"]);
  assert.equal(byId.get("canonical.undo-delete").isGlobalShortcut, false);
  assert.equal(byId.get("canonical.translate-en").inMenu, true);
  commands.forEach((entry) => assert.equal(entry.display, false, entry.internalId));
  assert.equal(commands.length, 15);
});

test("generated commands use real conceal MIME values and safe operational command bodies", () => {
  assert.equal(Core.isHighConfidenceSecret("visible", ["application/x-copyq-secret"]), true);
  assert.equal(Core.isHighConfidenceSecret("visible", ["org.nspasteboard.ConcealedType"]), true);
  const commands = buildCandidate().commands;
  const byId = new Map(commands.map((entry) => [entry.internalId, entry]));
  const dispatch = byId.get("canonical.dispatcher").cmd;
  assert.equal(dispatch.includes("application\\/x-copyq-secret"), true);
  assert.equal(dispatch.includes("org\\.nspasteboard\\.concealedtype"), true);
  const search = byId.get("canonical.regex-search").cmd;
  assert.match(search, /var names = tab\(\)/);
  assert.doesNotMatch(search, /var names = tabs\.split/);
  assert.match(search, /removeTab\('Search'\)/);
  const frequency = runtimeOnly(dispatch);
  assert.match(frequency, /frequent_usage_counts_v3/);
  assert.match(frequency, /CopyQCore\.recordFrequency/);
  assert.doesNotMatch(frequency.slice(frequency.indexOf("var frequency = null")), /ignore\(\)/);
  assert.match(frequency, /setData\(mimeOutputTab, 'Artifacts'\)/);
  assert.match(frequency, /setData\(mimeOutputTab, 'BIG'\)/);
  assert.match(frequency, /setData\(mimeOutputTab, 'Code'\)/);
  assert.match(frequency, /ItemSelection\('Frequent'\)/);
  assert.match(frequency, /setItemAtIndex/);
  assert.match(frequency, /\.move\(0\)/);
  assert.doesNotMatch(frequency.slice(frequency.indexOf("var frequency = null")), /remove\(/);
  assert.equal(frequency.indexOf("CopyQCore.recordFrequency") < frequency.indexOf("setData(mimeOutputTab, 'BIG')"), true);
  assert.equal(frequency.indexOf("CopyQCore.recordFrequency") < frequency.indexOf("setData(mimeOutputTab, 'Artifacts')"), true);
  assert.equal(frequency.indexOf("CopyQCore.recordFrequency") < frequency.indexOf("setData(mimeOutputTab, 'Code')"), true);
  const ocr = byId.get("canonical.ocr").cmd;
  assert.match(ocr, /selectedItemsData\(\)/);
  assert.doesNotMatch(ocr, /screenshotSelect|dialog\(/);
  assert.match(ocr, /env\('ProgramFiles'\)/);
  assert.match(ocr, /Tesseract-OCR/);
  assert.match(ocr, /'eng\+heb'/);
  assert.doesNotMatch(ocr, /\bgm\b/i);
  const sanitizer = byId.get("canonical.html-sanitizer").cmd;
  assert.match(sanitizer, /CopyQCore\.sanitizeHtml/);
  assert.doesNotMatch(sanitizer, /replace\(\/color\\s\*:\/g, 'xxx:'\)/);
  const toggle = byId.get("canonical.toggle-case").cmd;
  assert.match(toggle, /CopyQCore\.toggleCase/);
  const frequent = byId.get("canonical.show-frequent").cmd;
  assert.match(frequent, /menu\('Frequent'\)/);
  assert.doesNotMatch(frequent, /copyq menu/);
});

test("undo commands use the supported removal hook and private trash metadata without logging content", () => {
  const byId = new Map(buildCandidate().commands.map((entry) => [entry.internalId, entry]));
  const listener = runtimeOnly(byId.get("canonical.undoable-delete-listener").cmd);
  assert.match(listener, /const onItemsRemoved_|var onItemsRemoved_/);
  assert.match(listener, /global\.onItemsRemoved = function/);
  assert.match(listener, /ItemSelection\(\)\.current\(\)/);
  assert.match(listener, /ItemSelection\(\)\.selectRemovable\(\)/);
  assert.match(listener, /deselectSelection/);
  assert.doesNotMatch(listener, /current\(\)\.selectRemovable\(\)/);
  assert.match(listener, /application\/x-copyq-trash-source-tab/);
  assert.match(listener, /application\/x-copyq-trash-source-row/);
  assert.match(listener, /application\/x-copyq-trash-batch/);
  assert.match(listener, /application\/x-copyq-trash-deleted-at/);
  assert.match(listener, /application\/x-copyq-user-frequency-key/);
  assert.match(listener, /application\/x-copyq-user-frequency-count/);
  assert.match(listener, /CopyQCore\.dismissFrequency/);
  assert.match(listener, /CopyQCore\.isTrashExpired/);
  assert.match(listener, /onItemsRemoved_\(\)/);
  assert.match(listener, /copyq_undo_internal_remove/);
  assert.match(listener, /cleanupTrash\(\);\s*$/);
  const handler = listener.slice(listener.indexOf("global.onItemsRemoved = function"));
  assert.equal(handler.indexOf("write(0, items)") < handler.lastIndexOf("onItemsRemoved_();"), true);
  assert.match(handler, /catch \(error\).*remove\.apply\(this, written\.rows\(\)\).*settings\(V3_KEY, oldStateValue/s);
  assert.doesNotMatch(listener, /serverLog|popup/);

  const undo = runtimeOnly(byId.get("canonical.undo-delete").cmd);
  assert.match(undo, /NOTHING_TO_UNDO/);
  assert.match(undo, /CopyQCore\.restoreFrequency/);
  assert.match(undo, /application\/x-copyq-trash-batch/);
  assert.match(undo, /application\/x-copyq-undo-restore-batch/);
  assert.match(undo, /copyq_undo_internal_remove/);
  assert.match(undo, /try \{/);
  assert.match(undo, /catch \(error\)/);
  assert.match(undo, /rollbackInserted = ItemSelection\(targetTab\)\.select/);
  assert.equal(undo.indexOf("inserted.setItemsFormat(RESTORE_BATCH_MIME, undefined)") < undo.indexOf("settings(INTERNAL_REMOVE_KEY, batch)"), true);
  assert.equal(undo.indexOf("remove.apply(this, trashRows)") < undo.indexOf("trashCommitted = true"), true);
  assert.equal(undo.indexOf("if (trashCommitted)") < undo.indexOf("rollbackInserted = inserted"), true);
  assert.match(undo, /&Clipboard/);
  assert.match(undo, /delete record\.item\[/);
  assert.doesNotMatch(undo, /serverLog/);
});
