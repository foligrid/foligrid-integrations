const { API_ORIGIN } = require("../authentication");
const { listDocuments, normalizeOptionalParserId } = require("../documents");
const parserField = require("../parser_field");

async function findDocument(z, bundle) {
  const { documentId, invoice_number, parserId, status } = bundle.inputData;
  const id = typeof documentId === "string" ? documentId.trim() : documentId;
  if (id != null && id !== "") {
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{3,128}$/.test(id)) {
      throw new z.errors.Error("Enter a valid FoliGrid document ID.", "INVALID_DOCUMENT_ID", 400);
    }
    const response = await z.request({
      method: "GET",
      url: `${API_ORIGIN}/v1/documents/${encodeURIComponent(id)}`,
      raw: true,
      skipThrowForStatus: true,
    });
    if (response.status === 404) {
      return [];
    }
    if (response.status >= 400) {
      response.throwForStatus();
    }
    return [await response.json()];
  }

  const params = {
    limit: 10,
  };
  if (invoice_number) {
    params.invoice_number = invoice_number;
  }
  const validParserId = normalizeOptionalParserId(z, parserId);
  if (validParserId) {
    params.parserId = validParserId;
  }
  if (status) {
    params.status = status;
  }

  return listDocuments(z, params);
}

module.exports = {
  key: "find_document",
  noun: "Document",
  display: {
    label: "Find Document",
    description: "Get a document by ID, or search the first page by invoice number, parser, or status.",
  },
  operation: {
    inputFields: [
      {
        key: "documentId",
        label: "Document ID",
        type: "string",
        required: false,
        helpText: "Use the Document ID returned by Extract Document to get its current status and full result. When set, only the ID is used.",
      },
      {
        key: "invoice_number",
        label: "Invoice Number",
        type: "string",
        required: false,
        helpText: "Normalized or raw invoice number to search.",
      },
      parserField(false, "Filter by parser when searching without a Document ID."),
      {
        key: "status",
        label: "Status",
        type: "string",
        required: false,
        choices: ["ready", "needs_review", "queued", "processing", "rejected_duplicate", "failed_preflight", "failed"],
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
