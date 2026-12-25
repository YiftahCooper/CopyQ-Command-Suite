"use strict";

const { copyq } = require("./command-source");

function frequentBody() { return copyq(["menu('Frequent');"], []); }

module.exports = frequentBody;

