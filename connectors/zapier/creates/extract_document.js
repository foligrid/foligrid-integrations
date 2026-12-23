const { getBaseUrl } = require("../authentication");

async function extractDocument(z, bundle) {
  const { parserId, fileUrl, filename, externalId, sync } = bundle.inputData;
  const response = await z.request({
    method: "POST",
    url: `${getBaseUrl(bundle)}/v1/parsers/${encodeURIComponent(parserId)}/extract`,
    params: {
      sync: sync === false ? "false" : "true",
    },
    body: {
      fileUrl,
      filename: filename || undefined,
      externalId: externalId || undefined,
    },
  });
  return response.json;
}

module.exports = {
  key: "extract_document",
  noun: "Document",
  display: {
    label: "Extract Document",
    description: "Submit a PDF or image URL to a FoliGrid parser for structured AP extraction.",
    important: true,
  },
  operation: {
    inputFields: [
      {
        key: "parserId",
        label: "Parser ID",
        type: "string",
        required: true,
        helpText: "The FoliGrid parser ID that defines the target extraction schema.",
      },
      {
        key: "fileUrl",
        label: "File URL",
        type: "string",
        required: true,
        helpText: "Public or pre-signed HTTPS URL to the PDF, PNG, or JPG document.",
      },
      {
        key: "filename",
        label: "Filename",
        type: "string",
        required: false,
      },
      {
        key: "externalId",
        label: "External Reference ID",
        type: "string",
        required: false,
      },
      {
        key: "sync",
        label: "Wait for Synchronous Result",
        type: "boolean",
        required: false,
        default: "true",
      },
    ],
    perform: extractDocument,
    sample: {
      documentId: "doc_01JEXAMPLEQUEUED",
      status: "queued",
      pollUrl: "https://api.foligrid.com/v1/documents/doc_01JEXAMPLEQUEUED",
    },
  },
};
