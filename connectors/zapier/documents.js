const { API_ORIGIN } = require("./authentication");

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

module.exports = { listDocuments };
