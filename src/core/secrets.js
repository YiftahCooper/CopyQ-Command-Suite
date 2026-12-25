"use strict";

var common = require("./common");
var trim = common.trim;
var hasFormat = common.hasFormat;
var urls = require("./urls");
var credentialUrl = urls.credentialUrl;
var isStandaloneUrl = urls.isStandaloneUrl;

function decode(part) {
  var alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var input = part.replace(/-/g, '+').replace(/_/g, '/'); var out = ''; var bits = 0; var bitCount = 0; var i; var n;
  while (input.length % 4) input += '=';
  for (i = 0; i < input.length; i += 1) { if (input.charAt(i) === '=') break; n = alphabet.indexOf(input.charAt(i)); if (n < 0) return null; bits = (bits << 6) | n; bitCount += 6; while (bitCount >= 8) { bitCount -= 8; out += String.fromCharCode((bits >> bitCount) & 255); } }
  return out;
}
function validJwt(text) { var parts = text.split('.'); var head; var body; try { head = parts.length === 3 ? JSON.parse(decode(parts[0])) : null; body = parts.length === 3 ? JSON.parse(decode(parts[1])) : null; } catch (e) { return false; } return !!(head && body && typeof head.alg === 'string' && /^[A-Za-z0-9_-]+$/.test(parts[2] || '')); }
function secretFormat(formats) { return hasFormat(formats, /(?:application\/x-copyq-secret|org\.nspasteboard\.concealedtype|clipboard viewer ignore|x-kde-passwordmanagerhint|nspasteboard concealed|mimesecret|com\.agilebits\.onepassword|1password|bitwarden|keepass|lastpass|password-manager)/i); }
function imageFormat(formats) {
  return hasFormat(formats, /^image\//i)
    || hasFormat(formats, /^application\/x-qt-image$/i)
    || hasFormat(formats, /^(?:PNG|Bitmap|DeviceIndependentBitmap|Format17)$/i)
    || hasFormat(formats, /^application\/x-qt-windows-mime;\s*value="(?:PNG|Bitmap|DeviceIndependentBitmap|Format17)"$/i);
}
function structuredNonSecret(text) {
  return isStandaloneUrl(text)
    || /^(?:[A-Za-z]:[\\/]|\\\\|\/)[^\r\n]+$/.test(text)
    || /^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(text)
    || /^[A-Z][A-Z0-9]{1,9}-\d{1,10}$/.test(text);
}
// Provider key formats. npm also has ordinary variables such as npm_config_cache.
var KNOWN_KEY = '(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{12,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|npm_(?!(?:config|package|lifecycle)_)[A-Za-z0-9_-]{20,}|pypi-[A-Za-z0-9_-]{20,})';
// Telling code from literal values. A credential name followed by a colon or an
// equals sign introduces a value in a settings file, but often only a type, a
// call or another variable in source code.
var NAME = '[A-Za-z_$][\\w$]*';
var CHAIN = NAME + '(?:(?:\\?\\.|!\\.|\\.|->|::)' + NAME + ')*';
var CALL = new RegExp('^[!(*&{]*(' + CHAIN + ')(?:<[^()]*>)?\\(');
var LOOKUP = new RegExp('^[!(*&]*(' + CHAIN + ')\\[');
var GENERIC = new RegExp('^&?((?:' + NAME + '(?:\\.|::))*[A-Z]' + '[\\w$]*)<');
var LITERAL_OR_TYPE = /^(?:null|NULL|nil|None|undefined|NaN|true|false|True|False|TRUE|FALSE|[&*]?(?:string|String|str|bytes|Bytes|char|int|Int|integer|Integer|long|float|double|number|Number|bool|Bool|boolean|Boolean|any|Any|unknown|object|Object|void|never|SecretStr|SecureString)(?:\[\])?\??)$/;
// Names are made of words: few digits, vowels, and long runs between capitals.
// Measured on 69,000 identifiers from Python and npm packages, this accepts 97%
// of them and 1-6% of random mixed-case passwords of 14-20 characters.
function nameLike(word) {
  word = word.replace(/\$\d+/g, ''); // Compiled names such as this$1.
  return /^[A-Za-z_$][\w$]*$/.test(word) && word.split('_').every(function (part) {
    var letters = part.replace(/[^A-Za-z]/g, ''); var pieces = part.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+/g) || [];
    if (/\d{5}/.test(part) || (part.match(/\d+/g) || []).length > 1
        || (part.match(/[a-z][A-Z]/g) || []).length > Math.max(1, part.length / 4)) return false;
    return part.length < 8 || (letters.length >= pieces.length * 3
      && (letters.match(/[aeiouy]/gi) || []).length * 5 >= letters.length
      && !/[bcdfghjklmnpqrstvwxz]{5}/i.test(pieces.join(' ')));
  });
}
function nameChain(text) { return text.split(/\?\.|!\.|\.|->|::/).every(nameLike); }
function harmlessParts(text) { return text.split(/[^\w$]+/).every(function (part) { return part === '' || /^\d+$/.test(part) || nameLike(part); }); }
function opaqueLiteral(text) { return /^[\w+\/=.-]{8,}$/.test(text) && (!harmlessParts(text) || (/[a-z]/.test(text) && /[A-Z]/.test(text) && /\d/.test(text))); }
// Code whatever surrounds it. `after` is the text that follows the value.
function codeExpression(value, after) {
  var word = value.replace(/[)"'`:.]+$/, ''); var match; var parts;
  var more = /^[ \t]+\S/.test(after);
  if (/^[!-\/:-@\[-^`{-~]{1,3}$/.test(value)) return true;
  if (word && word.split('|').every(function (part) { return LITERAL_OR_TYPE.test(part); })) return true;
  // References and placeholders: shell, PHP, PowerShell, batch, templates, YAML tags, markup.
  if (/^\$(?:[A-Z_][A-Z0-9_]*|\d|[@*#?])$/.test(word) || /^\$(?:\(|[A-Za-z_]\w*(?:->|::|\[|\.[A-Za-z_])|[A-Za-z]+:[A-Za-z_])/.test(value)) return true;
  if (/^\$\{[A-Za-z_][\w.]*(?::?\?.*|:?-|[\/#%^].*)?$/.test(value) || (/^(?:\{+[\w.]+(?:![rsa]|:[^{}]*)?|\[[A-Za-z]+)$/.test(value) && /^[}\]]/.test(after))) return true;
  if (/^%(?:[A-Z_][A-Z0-9_]*%|(?:\(\w+\))?[sdqrv])$/.test(word) || /^(?:\$[A-Z_]+|\$\{[A-Z_]+|~)\/[\w.\/-]+$/.test(word) || /^<\/?[A-Za-z][A-Za-z-]*>?$/.test(value) || (more && /^[!@][A-Za-z]+$/.test(value))) return true;
  if (more && /^(?:await|new|async|function|typeof|lambda|not|yield\*?)$/.test(value)) return true;
  match = CALL.exec(value);
  if (match && nameChain(match[1])) return /\)(?:$|[.,;:()\[\]?"'`])|[(\[{]$/.test(value) || more || /^[,;}\]]/.test(after);
  match = LOOKUP.exec(value);
  if (match && nameChain(match[1])) return after.charAt(0) === ']';
  match = GENERIC.exec(value);
  if (match && nameChain(match[1])) return />/.test(value) || after.charAt(0) === ',';
  word = word.replace(/^[!(*&]+/, ''); parts = word.split(/\?\.|!\.|\.|->|::/);
  return parts.length > 1 && nameChain(word) && (parts.length > 2 || /^(?:self|this)$/.test(parts[0]) || /pass|token|secret|key|cred|auth/i.test(parts[parts.length - 1]));
}
// A plain name or expression: code only where the surroundings are code.
function possibleExpression(value) {
  var text = value.replace(/[)"'`:]+$/, '');
  return /^[ -~]+$/.test(text) && !/[@#^\\"'`]|[!%]$/.test(text) && harmlessParts(text);
}
function codeLine(line) {
  if (/^\s*[\w ]+=[^;"'()]*(?:;[\w ]+=[^;"'()]*)+;?\s*$/.test(line)) return false; // Connection string.
  return /(?:;|\)\s*(?:->.*)?[{:]|=>\s*\{|\w\()\s*$/.test(line) || /^\s*[)}\]]*\)[)}\];,]*\s*$/.test(line)
    || /=>|===|!==|&&|\|\||\w\s*:=\s/.test(line)
    || /^\s*(?:const|let|var)\s+[\w$\[{]/.test(line)
    || /^\s*(?:import\s+[\w.{*"']+|from\s+[\w.]+\s+import\b|package\s+[\w.]+\s*$|#include\b|#define\b|<\?php|@\w+|\/\/|\/\*|return(?:\s+[\w$.]+)?\s*$|return\b.*[(\[.])/.test(line)
    || /^\s*(?:export\s+(?:default|const|let|var|function|class|async|type|interface)|(?:async\s+)?(?:def|function|func|fn)|(?:public|private|protected|static|final|abstract)\s+\w+|(?:data\s+)?class|struct|interface|enum|impl|namespace)\s+[\w$*]/.test(line)
    || /^\s*(?:if|elif|else|for|while|with|try|except|finally|case)\b.*:\s*$/.test(line)
    || /^\s*(?:(?:self|this)\.|\$\w+(?:->\w+)*\s*=)/.test(line)
    || /^\s*(?:[\w$.]+\s*(?::\s*[\w.\[\]]+\s*)?=\s*)?(?:(?:await|new|return)\s+)?[\w$.]+\(.*\)[;:]?\s*$/.test(line)
    || /^\s*(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|WHERE)\s/.test(line);
}
function settingsLine(line) {
  return /^\s*(?:-\s+)?["']?[\w.-]+["']?\s*:(?:\s+(?!\w+ = )[^;,({\[]*)?$/.test(line) || /^\s*(?:export\s+|set\s+)?[\w.-]+=[^;,(]*$/.test(line)
    || /^\s*\[[\w .-]+\]\s*$/.test(line) || /^\s*\[?(?:\d{4}-\d\d-\d\d|\d\d:\d\d:\d\d|TRACE|DEBUG|INFO|WARN|ERROR)/.test(line);
}
// "Plainly code" means that more lines look like code than like settings or logs.
function plainlyCode(text) {
  var balance = 0;
  text.split(/\r\n?|\n/).forEach(function (line) {
    // Both ends are enough to recognize a line, however long it is.
    if (line.length > 1000) line = line.slice(0, 500) + ' ' + line.slice(-500);
    if (codeLine(line)) balance += 1; else if (settingsLine(line)) balance -= 1;
  });
  return balance > 0;
}
// Whitespace-free code that would otherwise look like a password: a call, or a
// numeric setting such as max_tokens=4096, or one markup element.
function compactCode(text) {
  var match = new RegExp('^(?:(' + CHAIN + ')=)?(' + CHAIN + ')\\((.*)\\);?$').exec(text);
  if (match) return (!match[1] || nameChain(match[1])) && nameChain(match[2]) && harmlessParts(match[3]);
  if (/^<([A-Za-z][\w-]*)(?:\s[^<>]*)?>[^<>]*<\/\1>$/.test(text)) return harmlessParts(text);
  match = /^-{0,2}([A-Za-z][A-Za-z_-]*)=\d+(?:\.\d+)?[,;]?$/.exec(text);
  return !!match && nameLike(match[1].replace(/-/g, '_')) && !/pass|pwd|pin|key|secret|cred|auth|otp|code/i.test(match[1]);
}
function historicalOpaqueSecret(text) {
  var classes = 0;
  if (text.length < 10 || text.length > 150 || /\s/.test(text)) return false;
  // Initial capitalization alone is normal prose, not evidence of a password.
  if (/^[A-Z][a-z]+$/.test(text)) return false;
  if (compactCode(text)) return false;
  // A compact document is not one password. Embedded credential detection
  // runs separately; this exemption only narrows the generic guessing rule.
  if (/^[\[{]/.test(text)) {
    try { if (typeof JSON.parse(text) === 'object') return false; } catch (e) {}
  }
  if (/[a-z]/.test(text)) classes += 1;
  if (/[A-Z]/.test(text)) classes += 1;
  if (/\d/.test(text)) classes += 1;
  return classes >= 2;
}
function explicitSecret(text) {
  if (/^-----BEGIN (?:[A-Z0-9 ]+ )?(?:PRIVATE KEY|OPENSSH PRIVATE KEY)-----/m.test(text) || validJwt(text)) return true;
  if (new RegExp('^' + KNOWN_KEY + '$').test(text)) return true;
  if (/^authorization:\s*(?:bearer|basic|token)\s+\S{12,}$/i.test(text)) return true;
  var assignment = /^\s*(?:export\s+)?(?:[A-Za-z_][A-Za-z0-9_]*(?:PASSWORD|TOKEN|SECRET|API_KEY)[A-Za-z0-9_]*|PASSWORD|TOKEN|SECRET|API_KEY)\s*=\s*(\S{12,})\s*$/i.exec(text);
  if (assignment && redactSecrets('secret = ' + assignment[1]).redacted) return true;
  if (credentialUrl(text) && redactSecrets(text).redacted) return true;
  return false;
}
function heuristicSecret(text) {
  if (/^[0-9a-f]{32,128}$/i.test(text)) return true;
  // A bare UUID can be an API key. Do not infer safety from its shape.
  if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text)) return true;
  if (structuredNonSecret(text)) return false;
  return historicalOpaqueSecret(text);
}
function isHighConfidenceSecret(value, formats) {
  var text = trim(value);
  return secretFormat(formats) || explicitSecret(text) || heuristicSecret(text);
}

// Only ambiguous guesses may be rescued. Explicit credentials, concealed
// clipboard data and non-text/internal events never receive an override.
function canSaveIgnoredOnce(input) {
  var text = trim(input && input.text);
  var formats = input && input.formats || [];
  if (secretFormat(formats) || imageFormat(formats)
      || (input && input.mimeOwner && formats.indexOf(input.mimeOwner) >= 0)
      || (input && input.mimeHidden && formats.indexOf(input.mimeHidden) >= 0)) return false;
  return heuristicSecret(text) && !explicitSecret(text) && !redactSecrets(text).redacted;
}
// Redacted mixed text may also be saved by explicit consent, while the original
// remains on the clipboard. Concealment/internal/image metadata is never bypassed.
function canSaveProtectedOnce(input) {
  var formats = input && input.formats || [];
  if (secretFormat(formats) || imageFormat(formats)
      || (input && input.mimeOwner && formats.indexOf(input.mimeOwner) >= 0)
      || (input && input.mimeHidden && formats.indexOf(input.mimeHidden) >= 0)) return false;
  return canSaveIgnoredOnce(input) || inspectClipboard(input).action === 'redacted';
}
function redactSecrets(value) {
  var original = String(value == null ? '' : value); var marker = '[REDACTED]';
  function replacement(value) { return !value || /^(?:\[REDACTED\]|\$\{[A-Za-z_][A-Za-z0-9_]*\}|\$env:[A-Za-z_][A-Za-z0-9_]*|process\.env\.[A-Za-z_][A-Za-z0-9_]*)$/.test(value) ? value : marker; }
  function reference(value) { return /^(?:\$[A-Z_][A-Z0-9_]*|\$?\{[A-Za-z_][\w.]*\}|%[A-Z_][A-Z0-9_]*%)$/.test(value) ? value : replacement(value); }
  function urlPart(url) {
    url = url.replace(/^((?:https?|ftps?):\/\/[^/\s:@]+:)([^/\s@]+)(@)/i, function (_, before, password, after) { return before + reference(password) + after; });
    url = url.replace(/([?&#](?:access_token|api[_-]?key|password|secret|token)=)([^&#\s`]+)/gi, function (_, before, secret) { return before + reference(secret); });
    return url.replace(/^(https?:\/\/calendar\.google\.com\/calendar\/ical\/[^\s/]+\/private-)[0-9a-f]{32}(\/basic\.ics(?:[?#]|$))/i, '$1' + marker + '$2');
  }
  // Quotes and line starts are tracked across the URL spans that split the text.
  var quote = ''; var lineHead = '';
  function track(text, from, to) {
    var i; var c;
    for (i = from; i < to; i += 1) {
      c = text.charAt(i);
      if (c === '\n') { lineHead = ''; quote = ''; continue; }
      if (lineHead.length < 100) lineHead += c;
      if (c === '\\' && quote) { i += 1; continue; }
      if (quote) { if (c === quote) quote = ''; continue; }
      // An apostrophe inside a word opens nothing, but the prefix in f'text' does.
      if (c === '"' || c === '`' || (c === "'" && (!/[A-Za-z0-9]/.test(text.charAt(i - 1)) || /(?:^|\W)[rbfu]{1,2}$/i.test(text.slice(Math.max(0, i - 3), i))))) quote = c;
    }
  }
  var code;
  function inCode() { if (code === undefined) code = plainlyCode(original); return code; }
  function labelledPart(text) {
    var pairs = /(\b(?:[A-Za-z_][A-Za-z0-9_]*[_-])?(?:password|passwd|token|secret|api[_-]?key|client[_-]?secret|access[_-]?token)(?:[_-][A-Za-z0-9_]+)?["']?)(?:\s*:\s*[&*]?[A-Za-z_][\w.]*(?:[<\[][\w\s,.|<>\[\]]{0,200}[>\]])?(?:\s*\|\s*\w+)*\s+(?==\s))?\s*(:=|=>|[:=])(\s*)(?:([rbfu]{1,2}|\$@?|@)?(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|`([^`]+)`)|(\[REDACTED\]|\$\{[A-Za-z_][A-Za-z0-9_]*\}|[^\s,;}\]]+))/gi;
    var output = ''; var copied = 0; var tracked = 0; var match; var start; var value; var quoted; var inner; var literal; var lineHeadAtKey = '';
    function hide(from, to, content) { if (from < copied) return; output += text.slice(copied, from) + replacement(content); copied = to; }
    function currentLine() { return lineHeadAtKey + text.slice(match.index, match.index + 500).split(/[\r\n]/)[0]; }
    function codeContext() { return codeLine(currentLine()) || inCode(); }
    function codeValue(value) {
      var after = text.slice(start + value.length, start + value.length + 80); var operator = match[2]; var gap = match[3];
      var before = text.slice(Math.max(0, match.index - 100), match.index);
      var lineStart = /(?:^|\n)[\t ]*(?:export\s+)?$/.test(before);
      if (operator === '=' && !gap && value.charAt(0) === '=') return /^={1,2}$/.test(value) || (!lineStart && codeContext()); // Comparison.
      if (operator === ':' && !gap && value.charAt(0) === ':') return true; // Scope, as in Token::new.
      if (/\n/.test(gap) && operator === ':' && (/^\s*(?:if|elif|else|for|while|with|case|when|unless|def|class|except)\b/.test(lineHeadAtKey) || /^[\w.-]+:$/.test(value))) return true;
      if (/[_-](?:file|path|dir)["']?$/i.test(match[1]) || codeExpression(value, after)) return true;
      if (operator === '=' && !gap) {
        if (/^\$[A-Za-z_]+$/.test(value) && nameLike(value.slice(1))) return true;
        // KEY=value is literal text in shells, settings, logs and connection
        // strings, even inside code. Arguments and declarations are not.
        if (quote || !(/[(,]\s*$/.test(before) || /[.>$@]$/.test(before) || /\b(?:const|let|var|val|auto|final|static|[Ss]tring)\s+$/.test(before) || /^;\s*(?:[\r\n]|$)/.test(after))) return false;
      }
      // A leading slash starts a regular expression or a comment.
      if (!codeContext()) return false;
      if (value.charAt(0) === '/') return true;
      // Comments, strings and settings lines inside code hold text, where only
      // an ordinary word is likely to be harmless.
      if (quote || /^\s*(?:\/[\/*]|[#*]|--)|\s(?:\/\/|#)\s/.test(lineHeadAtKey) || settingsLine(currentLine())) return nameChain(value.replace(/[)"'`:.!,?]+$/, '')) && !/\d|[$!]$/.test(value);
      return possibleExpression(value);
    }
    while ((match = pairs.exec(text))) {
      quoted = match[5] !== undefined ? match[5] : match[6] !== undefined ? match[6] : match[7];
      value = quoted === undefined ? match[8] : (match[4] || '') + text.charAt(pairs.lastIndex - 1) + quoted + text.charAt(pairs.lastIndex - 1);
      start = pairs.lastIndex - value.length;
      track(text, tracked, match.index); lineHeadAtKey = lineHead; track(text, match.index, start); tracked = start;
      // The next quote may close the string that contains the credential name.
      if (quote && text.charAt(start) === quote && /^(?:$|[\s)\],;}+.:%$&|<])/.test(text.charAt(start + 1))) { pairs.lastIndex = start + 1; continue; }
      if (quoted !== undefined) {
        // A template made only of names and placeholders is code.
        if (match[7] !== undefined && /\$\{/.test(quoted) && harmlessParts(quoted.replace(/\$\{[^}]*\}/g, ' '))) continue;
        hide(start + (match[4] || '').length + 1, pairs.lastIndex - 1, quoted);
      } else if ((literal = /^([\[({]+(?:[rbfu]{1,2})?)(["'])([^"'\r\n]*)\2/i.exec(text.slice(start, start + 300)))) {
        // The first item of a list. Lists named token_types and the like hold names.
        if (opaqueLiteral(literal[3]) || !/[_-][a-z]+$/i.test(match[1].replace(/^.*(?:password|passwd|token|secret|key)/i, ''))) hide(start + literal[1].length + 1, start + literal[0].length - 1, literal[3]);
        pairs.lastIndex = start + literal[0].length;
      } else if (!codeValue(value)) {
        // Inside a string, the value ends where the string does.
        inner = quote ? value.indexOf(quote) : -1;
        if (inner > 0) { value = value.slice(0, inner).replace(/(?:\\[nrt])+$/, ''); pairs.lastIndex = start + value.length; }
        hide(start, start + value.length, value);
      }
      else {
        // Look again inside a kept expression, for named or opaque literals.
        inner = /(["'`])([^"'`]*)\1/g;
        while ((literal = inner.exec(value))) if (opaqueLiteral(literal[2])) hide(start + literal.index + 1, start + inner.lastIndex - 1, literal[2]);
        pairs.lastIndex = start;
      }
    }
    track(text, tracked, text.length);
    return output + text.slice(copied);
  }
  function textPart(text) {
    text = text.replace(/-----BEGIN ((?:[A-Z0-9]+ )*PRIVATE KEY)-----[\s\S]*?(?:-----END \1-----|$)/g, marker);
    text = text.replace(/(\bauthorization\s*:\s*(?:bearer|basic|token)\s+)([^\s"'`,;]+)/gi, function (_, before, secret) { return before + reference(secret); });
    text = labelledPart(text);
    text = text.replace(new RegExp('\\b' + KNOWN_KEY + '\\b', 'g'), marker);
    return text.replace(/\b[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, function (candidate) { return validJwt(candidate) ? marker : candidate; });
  }
  // Separate URL spans so token-like path components are never guessed at.
  var result = ''; var position = 0; var urls = /(?:https?|ftps?|file):\/\/[^\s<>"']+/gi; var match;
  while ((match = urls.exec(original))) { result += textPart(original.slice(position, match.index)) + urlPart(match[0]); track(match[0], 0, match[0].length); position = urls.lastIndex; }
  result += textPart(original.slice(position));
  return { text: result, redacted: result !== original };
}

// Shared safety decision for integrated routing and protection-only installs.
// Destination classification and frequency state intentionally live elsewhere.
function inspectClipboard(input) {
  var text = String(input && input.text != null ? input.text : '');
  var formats = input && input.formats || [];
  if (secretFormat(formats)) return { action: 'ignored', frequencyEligible: false };
  var image = imageFormat(formats);
  // Images can carry opaque labels or Chromium metadata that look like passwords.
  // Guess only for text copies; explicit credentials and concealment still win.
  var wholeSecret = image ? explicitSecret(trim(text)) : isHighConfidenceSecret(text);
  var redaction = redactSecrets(text);
  var standalone = trim(redaction.text).replace(/[\u200b\u200e\u200f\u2066-\u2069]/g, '') === '[REDACTED]' || (!/[\r\n]/.test(trim(text)) && /^(?:authorization\s*:|(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=)/i.test(trim(text)) && wholeSecret);
  if (standalone || (!redaction.redacted && wholeSecret)) return { action: 'ignored', frequencyEligible: false };
  if (redaction.redacted) return { action: 'redacted', frequencyEligible: false, redactedText: redaction.text };
  if (image || (input && input.mimeOwner && formats.indexOf(input.mimeOwner) >= 0) || (input && input.mimeHidden && formats.indexOf(input.mimeHidden) >= 0)) return { action: 'passthrough', frequencyEligible: false };
  return { action: 'allowed', frequencyEligible: trim(text) !== '' };
}

module.exports = { validJwt: validJwt, secretFormat: secretFormat, isHighConfidenceSecret: isHighConfidenceSecret, redactSecrets: redactSecrets, inspectClipboard: inspectClipboard, canSaveIgnoredOnce: canSaveIgnoredOnce, canSaveProtectedOnce: canSaveProtectedOnce };
