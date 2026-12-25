"use strict";

const { copyq, selectedText } = require("./command-source");

function titleBody() { return copyq([...selectedText(), "var result = CopyQCore.titleCase(text); if (result === text) abort(); copy(result); paste();"], ["casing"]); }

module.exports = titleBody;
