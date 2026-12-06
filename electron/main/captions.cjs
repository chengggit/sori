// Production caption service. The factory lives in captions-core.cjs so tests
// can inject a stub YouTube library without exposing a test seam here.
const { createCaptions } = require("./captions-core.cjs");

module.exports = createCaptions();
