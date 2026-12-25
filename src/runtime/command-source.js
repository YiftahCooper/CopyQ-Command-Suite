"use strict";

const { bundleCore } = require("../bundle-core");

function script(lines, modules = []) {
  const helpers = bundleCore(modules);
  return (helpers ? helpers + "\n" : "") + lines.join("\n");
}
function copyq(lines, modules = []) { return "copyq:\n" + script(lines, modules); }

// copy() empties the clipboard before it knows whether anything is selected.
// When nothing is, put the previous contents back, with the marks that keep a
// password out of clipboard histories.
function copySelection() {
  var previous = {}; var copied = false; var formats = str(clipboard('?'));
  formats.split(/\r?\n/).forEach(function (format) {
    if (/^text\/|copyq|conceal|passwordmanager|clipboard ?viewer ?ignore|ExcludeClipboardContent|CanIncludeInClipboard|CanUploadToCloud|Preferred DropEffect/i.test(format)) previous[format] = clipboard(format);
  });
  // Screenshots are listed under Windows' own names, but CopyQ converts them.
  if (/^image\/|x-qt-image|"PNG"/im.test(formats)) previous['image/png'] = clipboard('image/png');
  try { copied = copy(); } catch (e) {}
  if (copied) return str(clipboard());
  if (Object.keys(previous).length) copy(previous);
  notification('.id', 'selection', '.message', 'NOTHING_SELECTED', '.time', 4000);
  return '';
}
function selectedText() { return [copySelection.toString().replace(/\r\n/g, "\n"), "var text = copySelection(); if (!text) abort();"]; }

module.exports = { copyq, script, selectedText };
