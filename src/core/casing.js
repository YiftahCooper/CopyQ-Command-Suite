"use strict";

function titleCase(text) {
  var words = String(text).toLowerCase().split(/(\s+)/);
  var minor = ['a', 'an', 'the', 'and', 'but', 'or', 'for', 'nor', 'as', 'at', 'by', 'from', 'in', 'into', 'near', 'of', 'on', 'onto', 'to', 'with'];
  var first = -1; var last = -1; var i;
  for (i = 0; i < words.length; i += 1) if (/\S/.test(words[i])) { if (first < 0) first = i; last = i; }
  return words.map(function (word, index) {
    if (index !== first && index !== last && minor.indexOf(word) >= 0) return word;
    // An opening quote or bracket comes before the letter to capitalize.
    return word.replace(/^(["'(\[{\u2018\u201C\u00AB]*)([\s\S])/, function (_, opening, letter) { return opening + letter.toUpperCase(); });
  }).join('').replace(/\bId\b/g, 'ID').replace(/\bTv\b/g, 'TV');
}
function toggleCase(value) { var text = String(value == null ? '' : value); var i; var character; for (i = 0; i < text.length; i += 1) { character = text.charAt(i); if (character !== character.toUpperCase() && character === character.toLowerCase()) return text.toUpperCase(); } return text.toLowerCase(); }

module.exports = { titleCase: titleCase, toggleCase: toggleCase };
