const { API_ORIGIN } = require("../authentication");
const restHook = require("./rest_hook");

async function listReadyDocuments(z, bundle) {
  const params = { status: "ready", limit: 25 };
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
  key: "new_verified_document",
  noun: "Document",
  display: {
    label: "Document Ready",
    description: "Triggers when a document reaches Ready status in a parser with Auto-export verified documents enabled.",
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
    ...restHook("document.ready"),
    performList: listReadyDocuments,
    sample: {
      id: "doc_01JEXAMPLEREADY",
      orgId: "org_acme",
      parserId: "prs_ap_invoice",
      status: "ready",
      event: "document.ready",
      deliveryId: "whd_01JEXAMPLEREADY",
      validation: {
        mathPassed: true,
        mathStatus: "verified",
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
