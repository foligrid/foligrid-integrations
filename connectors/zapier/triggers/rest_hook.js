const { Readable } = require("node:stream");
const { API_ORIGIN } = require("../authentication");
const { ID_PATTERN, normalizeOptionalParserId } = require("../documents");

function restHook(event) {
  return {
    async performSubscribe(z, bundle) {
      const parserId = normalizeOptionalParserId(z, bundle.inputData?.parserId);
      // Stream the request and response so Zapier's HTTP logs omit the
      // callback URL and the signing secret returned by FoliGrid.
      const payload = JSON.stringify({
        targetUrl: bundle.targetUrl,
        event,
        parserId,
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
      const rawHookId = bundle.subscribeData?.hookId;
      if (rawHookId == null || (typeof rawHookId === "string" && rawHookId.trim() === "")) {
        return {};
      }
      if (typeof rawHookId !== "string" || !ID_PATTERN.test(rawHookId.trim())) {
        throw new z.errors.Error("Enter a valid FoliGrid webhook subscription ID.", "INVALID_HOOK_ID", 400);
      }
      const hookId = rawHookId.trim();
      const response = await z.request({
        method: "DELETE",
        url: `${API_ORIGIN}/v1/hooks/${encodeURIComponent(hookId)}`,
        raw: true,
        skipThrowForStatus: true,
      });
      if (response.status === 404) {
        if (typeof response.text === "function") {
          await response.text().catch(() => "");
        }
        return {};
      }
      if (response.status >= 400) {
        response.throwForStatus();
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
