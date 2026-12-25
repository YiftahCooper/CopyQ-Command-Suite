"use strict";

// CopyQ reads each clipboard format separately. While another program holds the
// clipboard, plain text can come back empty and leave only the HTML or a link,
// which the secret check does not read. Return the text so that the check always has some.
// This never writes the system clipboard.
function missingClipboardText(formats, text) {
  if (CopyQCore.trim(text) || formats.indexOf(mimeOwner) >= 0 || formats.indexOf(mimeHidden) >= 0) return '';
  var before = CopyQCore.inspectClipboard({ text: '', formats: formats }).action;
  if (before === 'ignored') return '';
  var html = str(data(mimeHtml)); var link = CopyQCore.trim(str(data(mimeUriList))); var found = '';
  if (!/^(?:https?|ftps?):/i.test(link)) link = '';
  try { if (CopyQCore.trim(html) && str(clipboard(mimeHtml)) === html) found = str(clipboard(mimeText)); } catch (e) {}
  if (!CopyQCore.trim(found)) found = CopyQCore.htmlToText(html);
  if (link && found.indexOf(link) < 0) found = found ? found + '\n' + link : link;
  // An image needs no text of its own, unless that text gives a secret away.
  return before === 'passthrough' && CopyQCore.inspectClipboard({ text: found, formats: formats }).action === 'passthrough' ? '' : found;
}

module.exports = function clipboardTextSource() { return missingClipboardText.toString().replace(/\r\n/g, '\n'); };
