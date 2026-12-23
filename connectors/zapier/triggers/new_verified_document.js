const { getBaseUrl } = require("../authentication");

async function subscribeHook(z, bundle) {
  const response = await z.request({
    method: "POST",
    url: `${getBaseUrl(bundle)}/v1/hooks`,
    body: {
      targetUrl: bundle.targetUrl,
      event: "document.ready",
      parserId: (bundle.inputData && bundle.inputData.parserId) || null,
    },
  });
  return response.json;
}

async function unsubscribeHook(z, bundle) {
  const hookId = bundle.subscribeData && bundle.subscribeData.hookId;
  if (!hookId) {
    return {};
  }
  await z.request({
    method: "DELETE",
    url: `${getBaseUrl(bundle)}/v1/hooks/${encodeURIComponent(hookId)}`,
  });
  return {};
}

async function getDocumentFromHook(z, bundle) {
  const payload = bundle.cleanedRequest;
  if (Array.isArray(payload)) {
    return payload;
  }
  return payload ? [payload] : [];
}

async function listReadyDocuments(z, bundle) {
  const params = { status: "ready", limit: 25 };
  if (bundle.inputData && bundle.inputData.parserId) {
    params.parserId = bundle.inputData.parserId;
  }
  const response = await z.request({
    method: "GET",
    url: `${getBaseUrl(bundle)}/v1/documents`,
    params,
  });
  return (response.json && response.json.documents) || [];
}

module.exports = {
  key: "new_verified_document",
  noun: "Verified Document",
  display: {
    label: "New Verified Document",
    description:
      "Triggers immediately when a document passes AP math cross-footing and reaches `ready` status.",
    important: true,
  },
  operation: {
    type: "hook",
    inputFields: [
      {
        key: "parserId",
        label: "Parser ID",
        type: "string",
        required: false,
        helpText: "Optional. Filter notifications to a specific FoliGrid parser ID.",
      },
    ],
    performSubscribe: subscribeHook,
    performUnsubscribe: unsubscribeHook,
    perform: getDocumentFromHook,
    performList: listReadyDocuments,
    sample: {
      id: "doc_01JEXAMPLEREADY",
      orgId: "org_acme",
      parserId: "prs_ap_invoice",
      source: "email",
      status: "ready",
      event: "document.ready",
      deliveryId: "whd_01JEXAMPLEREADY",
      pageCount: 2,
      creditsCharged: 2,
      validation: {
        mathPassed: true,
        mathDiff: 0,
        minConfidence: 0.96,
        flags: [],
      },
      extractedSummary: {
        vendor_name: "Acme Industrial Supply",
        invoice_number: "INV-2026-0412",
        invoice_date: "2026-12-20",
        currency: "USD",
        grand_total: 1250.5,
      },
      createdAt: "2026-12-20T12:00:00Z",
      updatedAt: "2026-12-20T12:00:04Z",
    },
  },
};
