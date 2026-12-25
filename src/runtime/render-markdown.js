"use strict";

const { copyq } = require("./command-source");

// A web page or document supplies its own formatting, which must survive. An
// editor's HTML only colours the Markdown source, so it can be replaced.
function hasOwnFormatting(html) {
  return html !== '' && !/^(?:\s|<!--[^>]*-->|<\/?(?:html|head|body|meta)\b[^>]*>)*<(?:pre\b|div\s[^>]*white-space:\s*pre)/i.test(html);
}

function markdownBody() {
  return copyq([
    hasOwnFormatting.toString().replace(/\r\n/g, "\n"),
    // Only a new copy has an output tab, so the menu always renders.
    "if (str(data(mimeOutputTab)) && hasOwnFormatting(str(data(mimeHtml)))) abort();",
    "var text = data(mimeText); if (!text || !CopyQCore.isMarkdown(str(text))) abort();",
    "var appData = str(env('APPDATA')).replace(/\\\\/g, '/'); var result = null; try { result = execute('marked.cmd', null, text); } catch (e) {} if (!result) { try { result = execute(appData + '/npm/marked.cmd', null, text); } catch (e2) {} }",
    "if (!result || result.exit_code !== 0) { notification('.id', 'markdown', '.message', 'MARKDOWN_FAILED'); abort(); } setData(mimeHtml, result.stdout);",
  ], ["markdown"]);
}

module.exports = markdownBody;
