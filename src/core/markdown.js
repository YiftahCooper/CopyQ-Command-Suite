"use strict";

var isCode = require("./code").isCode;

function hasTable(lines) {
  return lines.some(function (line, index) {
    return index > 0 && lines[index - 1].indexOf('|') >= 0 && /^\s*\|?\s*:?-{3,}:?\s*\|[\s|:-]*$/.test(line);
  });
}
function isMarkdown(value) {
  var text = String(value == null ? '' : value).replace(/\r\n?/g, '\n'); var listItems;
  if (!text || /^\s*#!/.test(text)) return false;
  if (/(^|\n) {0,3}```[^\n]*\n[\s\S]*\n {0,3}```/.test(text)) return true;
  // Scripts and settings files begin comments with the same # as a heading.
  if (isCode(text)) return false;
  if (/(^|\n) {0,3}#{2,6}[ \t]+\S/.test(text) || /(^|\n) {0,3}#[ \t]+\S[^\n]*(?:\n[ \t]*\n|\n?$)/.test(text)) return true;
  if (/\[[^\]\n]+\]\((?:https?:\/\/|\/|#|\.{0,2}\/)[^)]+\)/.test(text)) return true;
  if (/(^|\n) {0,3}>[ \t]+\S/.test(text)) return true;
  if (hasTable(text.split('\n'))) return true;
  listItems = text.match(/(^|\n) {0,3}(?:[-+*]|\d+[.)])[ \t]+\S/g);
  return !!(listItems && listItems.length >= 2);
}

module.exports = { isMarkdown: isMarkdown };
