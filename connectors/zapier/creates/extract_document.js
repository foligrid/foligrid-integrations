const { Readable } = require("node:stream");
const { API_ORIGIN } = require("../authentication");
const parserField = require("../parser_field");

const extractionErrorMessages = new Map([
  ["INVALID_FILE_URL", "Enter a valid public or pre-signed HTTPS file URL."],
  ["DOWNLOAD_FAILED", "FoliGrid could not download the file. Check that the URL is accessible and has not expired."],
  ["NOT_FOUND", "FoliGrid could not find the parser. Check its ID and the connected organization."],
  ["QUOTA_EXCEEDED", "Your FoliGrid organization does not have enough credits for this extraction."],
  ["PASSWORD_PROTECTED", "The PDF is password-protected. Remove the password and try again."],
  ["CORRUPT_PDF", "The PDF could not be read. Upload a valid PDF and try again."],
  ["TOO_LARGE", "The file exceeds the processing size limit."],
  ["PAGE_LIMIT", "The document exceeds your plan's page limit."],
  ["UNSUPPORTED_ATTACHMENT", "The file type is unsupported. Use a PDF or a supported image."],
]);

async function extractDocument(z, bundle) {
  const { parserId, fileUrl, filename, externalId, sync } = bundle.inputData;
  const normalizedParserId = typeof parserId === "string" ? parserId.trim() : "";
  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(normalizedParserId)) {
    throw new z.errors.Error("Enter a valid FoliGrid parser ID.", "INVALID_PARSER_ID", 400);
  }
  const syncValue = typeof sync === "string" ? sync.trim().toLowerCase() : sync;
  const params = [true, false, "true", "false"].includes(syncValue) ? { sync: String(syncValue) } : {};
  const payload = JSON.stringify({
    fileUrl,
    filename: filename || undefined,
    externalId: externalId || undefined,
  });

  // Zapier omits the pre-signed URL and document contents from HTTP logs for streams.
  const response = await z.request({
    method: "POST",
    url: `${API_ORIGIN}/v1/parsers/${encodeURIComponent(normalizedParserId)}/extract`,
    params,
    headers: { "Content-Type": "application/json" },
    body: Readable.from([payload]),
    raw: true,
    skipThrowForStatus: true,
  });

  if (response.status >= 400) {
    const failure = await response.json().catch(() => undefined);
    const code = failure?.status === "failed_preflight" ? failure.errorCode : failure?.code;
    const message = extractionErrorMessages.get(code);
    if (message) {
      throw new z.errors.Error(message, code, response.status);
    }
    if (response.status === 422) {
      throw new z.errors.Error(
        "FoliGrid could not process this file. Check the file and your plan limits.",
        "EXTRACTION_REJECTED",
        response.status
      );
    }
    response.throwForStatus();
  }
  const document = await response.json();
  return response.status === 200 ? { ...document, documentId: document.id } : document;
}

module.exports = {
  key: "extract_document",
  noun: "Document",
  display: {
    label: "Extract Document",
    description: "Submit a PDF or image URL to a FoliGrid parser for structured AP extraction.",
  },
  operation: {
    inputFields: [
      parserField(true, "Select the FoliGrid parser to use for extraction."),
      {
        key: "fileUrl",
        label: "File URL",
        type: "string",
        required: true,
        helpText: "Public or pre-signed HTTPS URL to a PDF, PNG, JPEG, WebP, or TIFF file.",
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
        helpText: "Leave blank to let FoliGrid decide. Select No to queue processing and use the returned Document ID in Find Document.",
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
