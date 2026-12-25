"use strict";

const { copyq } = require("./command-source");

function regexBody() {
  return copyq([
    "var query = dialog('Search'); if (!query) abort(); var checked = CopyQCore.validateRegex(query); if (!checked.ok) { notification('.id', 'regex', '.message', checked.reason); abort(); }",
    // Collect before writing. A full tab silently drops its oldest items, so
    // stop at the limit and say how many matches did not fit. write() puts the
    // last item it is given on top.
    "var limit = Number(config('maxitems')); var names = tab(); var found = []; var matches = 0; for (var t = 0; t < names.length; t += 1) { if (names[t] === 'Search' || names[t] === '(trash)') continue; tab(names[t]); for (var i = 0; i < size(); i += 1) { if (!checked.value.test(str(read(mimeText, i)))) continue; matches += 1; if (found.length < limit) found.push(getItem(i)); } }",
    "if (names.indexOf('Search') >= 0) removeTab('Search'); tab('Search'); if (found.length) write(0, found.reverse());",
    "if (matches > found.length) notification('.id', 'regex', '.title', 'Search All Tabs', '.message', 'Showing the first ' + found.length + ' of ' + matches + ' matches.', '.time', 7000);",
  ], ["regex"]);
}

module.exports = regexBody;
