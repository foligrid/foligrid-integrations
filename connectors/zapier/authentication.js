const DEFAULT_BASE_URL = "https://api.foligrid.com";

function getBaseUrl(bundle) {
  const raw = (bundle && bundle.authData && bundle.authData.baseUrl) || DEFAULT_BASE_URL;
  return String(raw).replace(/\/+$/, "");
}

const authentication = {
  type: "custom",
  fields: [
    {
      key: "apiKey",
      label: "API Key",
      type: "password",
      required: true,
      helpText:
        "Find your organization API key (`rp_live_...`) in FoliGrid under Integrations -> API Keys.",
    },
    {
      key: "baseUrl",
      label: "API Base URL",
      type: "string",
      required: false,
      default: DEFAULT_BASE_URL,
      helpText: "Leave default for FoliGrid Cloud (`https://api.foligrid.com`).",
    },
  ],
  test: async (z, bundle) => {
    const response = await z.request({
      method: "GET",
      url: `${getBaseUrl(bundle)}/v1/parsers`,
      params: { status: "active" },
    });
    if (response.status >= 400) {
      throw new z.errors.Error(
        `Authentication failed with status ${response.status}`,
        "AuthenticationError",
        response.status
      );
    }
    return response.json;
  },
  connectionLabel: (z, bundle) => {
    const prefix = bundle.authData && bundle.authData.apiKey
      ? String(bundle.authData.apiKey).slice(0, 12)
      : "rp_live";
    return `FoliGrid (${prefix}...)`;
  },
};

function addAuthHeader(request, z, bundle) {
  if (bundle && bundle.authData && bundle.authData.apiKey) {
    request.headers = request.headers || {};
    request.headers.Authorization = `Bearer ${bundle.authData.apiKey}`;
  }
  return request;
}

module.exports = {
  DEFAULT_BASE_URL,
  getBaseUrl,
  authentication,
  addAuthHeader,
};
