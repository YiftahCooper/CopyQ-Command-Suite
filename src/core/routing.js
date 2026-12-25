"use strict";

var common = require("./common");
var trim = common.trim;
var secrets = require("./secrets");
var inspectClipboard = secrets.inspectClipboard;
var isStandaloneUrl = require("./urls").isStandaloneUrl;
var isArtifact = require("./artifacts").isArtifact;
var isCode = require("./code").isCode;

// One link or nameserver, or a list with nothing else in it.
function isUrlList(text) {
  // Limit the guess to common endings to avoid routing ordinary filenames
  // and dotted identifiers into URLs. No DNS lookup is needed.
  var hostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|net|edu|gov|mil|arpa|info|biz|io|ai|app|dev|cloud|co|uk|il|de|eu)$/i;
  return trim(text).split(/[\r\n]+/).every(function (line) {
    var name = trim(line).replace(/\.$/, '');
    return isStandaloneUrl(line) || (name.length <= 253 && hostname.test(name));
  });
}
function destination(text) { return isUrlList(text) ? 'url' : isArtifact(text) ? 'artifacts' : isCode(text) ? 'code' : 'default'; }

function route(input) {
  var text = String(input && input.text != null ? input.text : '');
  var policy = inspectClipboard(input); var eligible = policy.frequencyEligible;
  if (policy.action === 'ignored' || policy.action === 'passthrough') return policy;
  // Size is judged by what was copied, everything else by what will be saved.
  if (policy.action === 'redacted') return { action: text.length >= 5000 ? 'big' : destination(policy.redactedText), frequencyEligible: false, redactedText: policy.redactedText };
  return { action: text.length >= 5000 ? 'big' : destination(text), frequencyEligible: eligible };
}

module.exports = { route: route };
