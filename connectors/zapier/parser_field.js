const { API_ORIGIN } = require("./authentication");

async function listParserChoices(z) {
  // Stream the response so the full parser configurations stay out of Zapier's HTTP logs.
  const response = await z.request({
    method: "GET",
    url: `${API_ORIGIN}/v1/parsers`,
    params: { status: "active" },
    raw: true,
  });
  const { parsers } = await response.json();
  return {
    results: parsers.map(({ id, name }) => ({ id, label: name || id })),
  };
}

module.exports = function parserField(required, helpText) {
  return {
    key: "parserId",
    label: "Parser",
    type: "string",
    required,
    helpText,
    choices: { perform: listParserChoices },
  };
};
