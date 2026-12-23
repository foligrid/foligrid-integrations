const { getBaseUrl } = require("../authentication");

async function subscribeHook(z, bundle) {
  const response = await z.request({
    method: "POST",
    url: `${getBaseUrl(bundle)}/v1/hooks`,
    body: {
      targetUrl: bundle.targetUrl,
      event: "document.needs_review",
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

async function listNeedsReviewDocuments(z, bundle) {
  const params = { status: "needs_review", limit: 25 };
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
  key: "document_needs_review",
  noun: "Document Needing Review",
  display: {
    label: "Document Needs Review",
    description:
      "Triggers when a document fails math cross-footing, triggers duplicate/price anomaly detection, or has low confidence.",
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
    performList: listNeedsReviewDocuments,
    sample: {
      id: "doc_01JEXAMPLEREVIEW",
      orgId: "org_acme",
      parserId: "prs_ap_invoice",
      source: "email",
      status: "needs_review",
      event: "document.needs_review",
      deliveryId: "whd_01JEXAMPLEREVIEW",
      pageCount: 1,
      creditsCharged: 1,
      validation: {
        mathPassed: false,
        mathDiff: 12.5,
        minConfidence: 0.91,
        flags: ["MATH_MISMATCH", "DUPLICATE_CANDIDATE"],
      },
      extractedSummary: {
        vendor_name: "Northwind Logistics",
        invoice_number: "NW-8841",
        currency: "USD",
        grand_total: 412.5,
      },
      createdAt: "2026-12-20T12:15:00Z",
      updatedAt: "2026-12-20T12:15:05Z",
    },
  },
};
