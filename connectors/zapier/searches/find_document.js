const { getBaseUrl } = require("../authentication");

async function findDocument(z, bundle) {
  const params = {
    limit: 10,
  };
  if (bundle.inputData.invoice_number) {
    params.invoice_number = bundle.inputData.invoice_number;
  }
  if (bundle.inputData.parserId) {
    params.parserId = bundle.inputData.parserId;
  }
  if (bundle.inputData.status) {
    params.status = bundle.inputData.status;
  }

  const response = await z.request({
    method: "GET",
    url: `${getBaseUrl(bundle)}/v1/documents`,
    params,
  });

  return (response.json && response.json.documents) || [];
}

module.exports = {
  key: "find_document",
  noun: "Document",
  display: {
    label: "Find Document",
    description: "Find an extracted document by invoice number, parser, or status.",
  },
  operation: {
    inputFields: [
      {
        key: "invoice_number",
        label: "Invoice Number",
        type: "string",
        required: false,
        helpText: "Normalized or raw invoice number to search.",
      },
      {
        key: "parserId",
        label: "Parser ID",
        type: "string",
        required: false,
      },
      {
        key: "status",
        label: "Status",
        type: "string",
        required: false,
        choices: ["ready", "needs_review", "queued", "processing", "failed_preflight", "failed"],
      },
    ],
    perform: findDocument,
    sample: {
      id: "doc_01JEXAMPLEFOUND",
      orgId: "org_acme",
      parserId: "prs_ap_invoice",
      status: "ready",
      normalizedInvoiceNumber: "INV20260412",
      extractedSummary: {
        vendor_name: "Acme Industrial Supply",
        invoice_number: "INV-2026-0412",
        grand_total: 1250.5,
      },
    },
  },
};
