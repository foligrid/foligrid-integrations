const API_ORIGIN = "https://api.foligrid.com";

const authentication = {
  type: "custom",
  fields: [
    {
      key: "apiKey",
      label: "API Key",
      type: "password",
      required: true,
      helpText:
        "Find your organization API key in FoliGrid under Integrations → API Keys. The connection requires parsers:read. Grant extract for extraction, documents:read for lookups and trigger previews, and hooks:write for instant triggers.",
    },
  ],
  test: async (z) => {
    const response = await z.request({
      method: "GET",
      url: `${API_ORIGIN}/v1/parsers`,
      params: { status: "active" },
      raw: true,
      skipThrowForStatus: true,
    });
    if (response.status >= 400) {
      throw new z.errors.Error(
        `Authentication failed with status ${response.status}`,
        "AuthenticationError",
        response.status
      );
    }
    await response.arrayBuffer();
    return { authenticated: true };
  },
};

function addAuthHeader(request, z, bundle) {
  if (!URL.canParse(request.url)) {
    return request;
  }

  const url = new URL(request.url);
  if (url.protocol !== "https:" || url.origin !== API_ORIGIN || url.username || url.password) {
    return request;
  }

  request.redirect = "error";
  if (bundle?.authData?.apiKey) {
    request.headers = request.headers || {};
    request.headers.Authorization = `Bearer ${bundle.authData.apiKey}`;
  }
  return request;
}

module.exports = {
  API_ORIGIN,
  authentication,
  addAuthHeader,
};
