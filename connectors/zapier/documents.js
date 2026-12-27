const { API_ORIGIN } = require("./authentication");

const ID_PATTERN = /^[a-zA-Z0-9_-]{3,128}$/;

function normalizeOptionalParserId(z, rawParserId) {
  if (rawParserId == null) {
    return null;
  }
  if (typeof rawParserId !== "string") {
    throw new z.errors.Error("Enter a valid FoliGrid parser ID.", "INVALID_PARSER_ID", 400);
  }
  const trimmed = rawParserId.trim();
  if (trimmed === "") {
    return null;
  }
  if (!ID_PATTERN.test(trimmed)) {
    throw new z.errors.Error("Enter a valid FoliGrid parser ID.", "INVALID_PARSER_ID", 400);
  }
  return trimmed;
}

async function listDocuments(z, params) {
  // Keep document contents out of the HTTP logs while returning them to the Zap.
  const response = await z.request({
    method: "GET",
    url: `${API_ORIGIN}/v1/documents`,
    params,
    raw: true,
  });
  const data = await response.json();
  return data?.documents || [];
}

module.exports = { ID_PATTERN, listDocuments, normalizeOptionalParserId };
