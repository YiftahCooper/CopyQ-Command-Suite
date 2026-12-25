"use strict";

// Recognizing code, for the Code tab and for deciding whether a credential name
// introduces a value or only a type, a call or another variable.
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
// For the Code tab a sentence counts against code, because many sentences start
// with a keyword: "let me know", "class starts at nine", "import taxes".
function sentenceLine(line) {
  var words = line.replace(/^\s*(?:(?:[-*+]|\d+[.)])\s+|@(?=\w+\s))/, '').replace(/\]\([^)\s]*\)/g, ']');
  if (!/^\s*(?:[("'\u201C[]*[A-Za-z\u00C0-\uFFFF][\w'\u2019\/\u00C0-\uFFFF-]*["'\u201D)\]]*[,.!?:;]*\s+){3,}[("'\u201C[]*[\w\u00C0-\uFFFF].*$/.test(words)) return false;
  if (/;\s*$/.test(words) && words.split(/\s+/).length < 7) return false; // unsigned long int count;
  return !/[{}=<>\\|&$`]|[{(]\s*$|\w[(\[]|\w\.\w+\(/.test(words)
    && !/^\s*(?:from\s+[\w.]+\s+import\s|import\s+[\w.]+\s+as\s|(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|WHERE)\s|(?:if|elif|for|while|with|except|case)\s.*:\s*$|(?:public|private|protected|static|final|abstract|export)\s)/.test(words);
}
// One to three plain words prove nothing, except in an import or a named type.
function plainWords(line) {
  return /^\s*@?[A-Za-z\u00C0-\uFFFF][\w'\u2019-]*(?:[,.!?]*\s+[\w'\u2019-]+){0,2}[,.!?]*\s*$/.test(line)
    && !/^\s*(?:import\s+[\w.]+|(?:class|struct|interface|enum|namespace)\s+[A-Z]\w*|package\s+[\w.]*\.[\w.]+)\s*$/.test(line);
}
// Statements that say nothing about credentials but are plainly not prose.
function statementLine(line) {
  return /^\s*(?:\}\s*)?(?:else\s+)?(?:if|for|while|switch|catch)\s*\([^)]*[=<>!.&|;(][^)]*\)/.test(line)
    || /^\s*(?:fi|done|esac)\s*$|;\s*(?:then|do)\s*$|\$\(|^\s*(?:if|while|elif)\s+(?:!\s+)?\[|"\$\{?\w+\}?"|^\s*(?:local|readonly|export|declare)\s+\w+=/.test(line);
}
function isCode(value) {
  var text = String(value == null ? '' : value); var balance = 0; var code = 0;
  if (/^\s*#!/.test(text)) return true;
  text.split(/\r\n?|\n/).forEach(function (line) {
    if (line.length > 1000) line = line.slice(0, 500) + ' ' + line.slice(-500);
    if (plainWords(line)) return;
    if (sentenceLine(line)) balance -= 1;
    else if (codeLine(line) || statementLine(line)) { balance += 1; code += 1; }
    else if (settingsLine(line)) balance -= 1;
  });
  return code > 0 && balance > 0;
}

module.exports = { codeLine: codeLine, settingsLine: settingsLine, plainlyCode: plainlyCode, isCode: isCode };
