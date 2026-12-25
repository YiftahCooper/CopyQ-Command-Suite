"use strict";

const { copyq, selectedText } = require("./command-source");

function toggleBody() { return copyq([...selectedText(), "var result = CopyQCore.toggleCase(text); if (result === text) abort(); copy(result); paste();"], ["casing"]); }

module.exports = toggleBody;
