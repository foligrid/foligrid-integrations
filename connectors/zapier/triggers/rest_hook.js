const { Readable } = require("node:stream");
const { API_ORIGIN } = require("../authentication");

function restHook(event) {
  return {
    async performSubscribe(z, bundle) {
      // Stream the request and response so Zapier's HTTP logs omit the
      // callback URL and the signing secret returned by FoliGrid.
      const payload = JSON.stringify({
        targetUrl: bundle.targetUrl,
        event,
        parserId: bundle.inputData?.parserId || null,
      });
      const response = await z.request({
        method: "POST",
        url: `${API_ORIGIN}/v1/hooks`,
        headers: { "Content-Type": "application/json" },
        body: Readable.from([payload]),
        raw: true,
        skipThrowForStatus: true,
      });
      if (response.status === 403) {
        throw new z.errors.Error(
          "FoliGrid denied the subscription. Check that your API key has the hooks:write scope.",
          "FORBIDDEN",
          response.status
        );
      }
      if (response.status >= 400) {
        response.throwForStatus();
      }
      const { hookId, active } = await response.json();
      if (typeof hookId !== "string" || !hookId) {
        throw new Error("FoliGrid did not return a subscription ID.");
      }
      return { hookId, active };
    },

    async performUnsubscribe(z, bundle) {
      const hookId = bundle.subscribeData?.hookId;
      if (hookId) {
        await z.request({
          method: "DELETE",
          url: `${API_ORIGIN}/v1/hooks/${encodeURIComponent(hookId)}`,
          raw: true,
        });
      }
      return {};
    },

    perform(z, bundle) {
      const payload = bundle.cleanedRequest;
      if (!payload) {
        return [];
      }
      return Array.isArray(payload) ? payload : [payload];
    },
  };
}

module.exports = restHook;
