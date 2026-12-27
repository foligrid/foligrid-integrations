import { apiKeyProp, getDocument } from "../../foligrid.mjs";

export default {
  key: "foligrid-get-document",
  name: "Get Document by ID",
  description: "Check the status of an invoice or purchase order and route it for delivery or review.",
  version: "0.0.1",
  type: "action",
  annotations: {
    destructiveHint: false,
    openWorldHint: false,
    readOnlyHint: true,
  },
  props: {
    apiKey: apiKeyProp,
    documentId: {
      type: "string",
      label: "Document ID",
      description: "Use the ID returned by Extract Document. The API key needs `documents:read`.",
    },
    includeExtractedData: {
      type: "boolean",
      label: "Include Extracted Data",
      description: "Return supported invoice and purchase order fields. The fields can appear in execution history and downstream steps.",
      optional: true,
      default: false,
    },
  },
  async run() {
    return getDocument(this);
  },
};
