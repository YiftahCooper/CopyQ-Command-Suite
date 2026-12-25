"use strict";

var common = require("./common");
var trim = common.trim;

// Splits declarations on semicolons, except those inside quotes, parentheses
// (url(data:image/png;base64,...)) and entities (&quot;).
function visibleStyle(style) {
  var declarations = style.match(/(?:&#?\w+;|"[^"]*"|'[^']*'|\((?:"[^"]*"|'[^']*'|\([^()]*\)|[^()"'])*\)|[^;])+/g) || [];
  return declarations.filter(function (declaration) {
    var name = trim(declaration.split(':')[0]).toLowerCase();
    return name && name !== 'color' && name !== 'background' && name !== 'background-color';
  }).join(';');
}
// Changes attributes inside tags only, never the text between them.
function sanitizeHtml(value) {
  return String(value == null ? '' : value).replace(/<[A-Za-z](?:"[^"]*"|'[^']*'|[^"'>])*>/g, function (tag) {
    return tag.replace(/(\s+)([^\s=>"'\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>"']+))?/g, function (attribute, space, name, quoted) {
      var quote; var style; name = name.toLowerCase();
      if (quoted === undefined) return attribute;
      if (name === 'color' || name === 'bgcolor') return '';
      if (name !== 'style' || !/^["']/.test(quoted)) return attribute;
      quote = quoted.charAt(0); style = visibleStyle(quoted.slice(1, -1));
      return style ? space + 'style=' + quote + style + quote : '';
    });
  });
}

// The readable text of a copy that arrived without a plain-text version.
function htmlToText(value) {
  var html = String(value == null ? '' : value);
  var names = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201C', rdquo: '\u201D' };
  var keepsLines = /<pre\b|white-space\s*:\s*(?:pre|break-spaces)/i.test(html);
  html = html.replace(/\u0001|<!--[\s\S]*?-->/g, '').replace(/<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/gi, '');
  if (!keepsLines) html = html.replace(/\s+/g, ' ');
  // Every other tag starts or ends a block. Text in different blocks must not
  // run together, or a key after a label is no longer recognizable.
  html = html.replace(/<(\/?)([A-Za-z][\w:-]*)(?:"[^"]*"|'[^']*'|[^"'>])*>/g, function (_, closing, name) {
    if (/^br$/i.test(name)) return '\n';
    if (/^t[dh]$/i.test(name)) return closing ? '\t' : '';
    return /^(?:a|abbr|acronym|b|bdi|bdo|big|cite|code|data|del|dfn|em|font|i|img|ins|kbd|mark|meta|nobr|o:p|q|s|samp|small|span|strike|strong|sub|sup|time|tt|u|var|wbr)$/i.test(name) ? '' : '\u0001';
  }).replace(/<[!?][^>]*>/g, '');
  html = keepsLines ? html.replace(/\u0001+/g, '\u0001') : html.replace(/ ?\u0001[ \u0001]*/g, '\u0001');
  html = html.replace(/\n\u0001/g, '\n').replace(/\u0001/g, '\n');
  html = html.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, function (entity, decimal, hex, name) {
    var code = decimal ? parseInt(decimal, 10) : hex ? parseInt(hex, 16) : 0;
    if (name) return Object.prototype.hasOwnProperty.call(names, name.toLowerCase()) ? names[name.toLowerCase()] : entity;
    if (code === 160) return ' ';
    if (!code || code > 0x10FFFF) return entity;
    return code > 0xFFFF ? String.fromCharCode(0xD800 + ((code - 0x10000) >> 10), 0xDC00 + ((code - 0x10000) & 0x3FF)) : String.fromCharCode(code);
  });
  if (!keepsLines) html = html.replace(/\n +/g, '\n');
  return html.replace(/\u00A0/g, ' ').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\s+$/g, '');
}

module.exports = { sanitizeHtml: sanitizeHtml, htmlToText: htmlToText };
