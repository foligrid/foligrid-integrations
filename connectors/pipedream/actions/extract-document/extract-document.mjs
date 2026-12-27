import { apiKeyProp, submitExtraction } from "../../foligrid.mjs";

export default {
  key: "foligrid-extract-document",
  name: "Extract Document",
  description: "Submit an invoice or purchase order to FoliGrid for extraction. Returns a document ID and routing status.",
  version: "0.0.1",
  type: "action",
  annotations: {
    destructiveHint: false,
    openWorldHint: true,
    readOnlyHint: false,
  },
  props: {
    apiKey: apiKeyProp,
    parserId: {
      type: "string",
      label: "Parser ID",
      description: "The ID of an active parser in your organization. The API key needs `extract` or `documents:write`.",
    },
    fileUrl: {
      type: "string",
      label: "File URL",
      description: "Provide a public or pre-signed HTTPS URL to a PDF, PNG, JPEG, WebP, or TIFF file.",
      secret: true,
    },
    filename: {
      type: "string",
      label: "Filename",
      description: "Optional original filename, including the extension.",
      optional: true,
    },
    externalId: {
      type: "string",
      label: "External Reference ID",
      description: "Optional reference from your source system, up to 512 UTF-8 bytes.",
      optional: true,
    },
    sync: {
      type: "boolean",
      label: "Request Synchronous Extraction",
      description: "Leave blank to let FoliGrid decide. Set to false to request background processing.",
      optional: true,
    },
  },
  async run() {
    return submitExtraction(this);
  },
};
