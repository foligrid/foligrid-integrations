const { API_ORIGIN } = require("../authentication");
const restHook = require("./rest_hook");

async function listNeedsReviewDocuments(z, bundle) {
  const params = { status: "needs_review", limit: 25 };
  if (bundle.inputData && bundle.inputData.parserId) {
    params.parserId = bundle.inputData.parserId;
  }
  const response = await z.request({
    method: "GET",
    url: `${API_ORIGIN}/v1/documents`,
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
    ...restHook("document.needs_review"),
    performList: listNeedsReviewDocuments,
    sample: {
      id: "doc_01JEXAMPLEREVIEW",
      orgId: "org_acme",
      parserId: "prs_ap_invoice",
      status: "needs_review",
      event: "document.needs_review",
      deliveryId: "whd_01JEXAMPLEREVIEW",
      validation: {
        mathPassed: false,
        mathStatus: "failed",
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
