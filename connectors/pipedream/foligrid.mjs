const apiOrigin = "https://api.foligrid.com";
const safeId = /^(?!rp_live_)[A-Za-z0-9_-]{3,128}$/;
const pendingStatuses = new Set(["queued", "processing"]);
const resultStatuses = new Set(["ready", "needs_review"]);
const stoppedStatuses = new Set(["rejected_duplicate", "failed_preflight", "failed"]);
const mathStatuses = new Set(["verified", "failed", "insufficient_data", "not_applicable"]);
const validationFlags = new Set([
  "MATH_MISMATCH", "MATH_INSUFFICIENT_DATA", "LOW_CONFIDENCE", "DUPLICATE_CANDIDATE",
  "PRICE_ANOMALY", "MISSING_REQUIRED_FIELD", "SCHEMA_MISMATCH",
]);
const documentErrors = new Set([
  "PASSWORD_PROTECTED", "CORRUPT_PDF", "TOO_LARGE", "PAGE_LIMIT", "ZIP_REJECTED",
  "UNSUPPORTED_ATTACHMENT", "WINMAIL_DAT_UNSUPPORTED", "LINK_ONLY_EMAIL", "QUOTA_EXCEEDED",
  "QUEUE_UNAVAILABLE", "SOURCE_UNAVAILABLE", "ZDR_UNAVAILABLE",
]);

export const apiKeyProp = {
  type: "string",
  label: "FoliGrid API Key",
  description: "Create an organization key under Integrations → API Keys in FoliGrid.",
  secret: true,
};

function normalizeId(value, type) {
  const id = typeof value === "string" ? value.trim() : "";
  if (!safeId.test(id)) throw new Error(`Enter a valid FoliGrid ${type} ID.`);
  return id;
}

function normalizeFileUrl(value) {
  const fileUrl = typeof value === "string" ? value.trim() : "";
  const hasHttpsAuthority = /^https:\/\/[^/?#@]+(?:[/?]|$)/i.test(fileUrl);
  if (!hasHttpsAuthority || /[\s\\#\p{Cc}]/u.test(fileUrl) || !URL.canParse(fileUrl)) {
    throw new Error("Enter a public or pre-signed HTTPS file URL without credentials or a fragment.");
  }
  // Keep the original query encoding and order for signed URLs. FoliGrid fetches the file.
  return fileUrl;
}

async function request(apiKey, path, body) {
  if (typeof apiKey !== "string" || !/^[A-Za-z0-9._~+/-]+=*$/.test(apiKey)) {
    throw new Error("Enter a valid FoliGrid API key.");
  }

  const isExtraction = body !== undefined;
  let response;
  try {
    response = await fetch(new URL(path, apiOrigin), {
      method: isExtraction ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(25_000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        ...(isExtraction && { "Content-Type": "application/json" }),
      },
      body: isExtraction ? JSON.stringify(body) : undefined,
    });
  } catch {
    const nextStep = isExtraction ? " Check the parser's documents before submitting again." : "";
    throw new Error(`Could not reach FoliGrid within this request.${nextStep}`);
  }

  const status = response.status;
  if (status !== 200 && !(isExtraction && (status === 202 || status === 422))) {
    await response.body?.cancel().catch(() => {});
    const scope = isExtraction ? "extract or documents:write" : "documents:read";
    const resource = isExtraction ? "parser" : "document";
    const messages = {
      400: "FoliGrid rejected the request. Check the supplied fields.",
      401: "Check the FoliGrid API key and replace it if it has been revoked.",
      402: "Check the FoliGrid organization's processing credits and plan.",
      403: `The FoliGrid key needs the ${scope} scope for this action. Check your organization's access as well.`,
      404: `Check the FoliGrid ${resource} ID and the organization that owns it.`,
      413: "The file exceeds your organization's processing size limit.",
      429: "FoliGrid's rate limit was reached. Wait before retrying.",
    };
    const fallback = status >= 500 ? "FoliGrid is temporarily unavailable." : "FoliGrid could not complete the request.";
    throw new Error(`${messages[status] ?? fallback} (HTTP ${status})`);
  }

  try {
    return { status, data: await response.json() };
  } catch {
    throw new Error("FoliGrid returned unreadable JSON.");
  }
}

function routingResult(
  documentId,
  status,
  validation,
  errorCode,
  { deletionPending = false, duplicateOfDocId = null } = {},
) {
  const observedFlags = Array.isArray(validation?.flags) ? validation.flags : null;
  const mathStatus = mathStatuses.has(validation?.mathStatus) ? validation.mathStatus : null;
  const hasDuplicateLink = typeof duplicateOfDocId === "string" && duplicateOfDocId.trim() !== "";
  let route = "stop";
  if (deletionPending === true) {
    route = "stop";
  } else if (pendingStatuses.has(status)) {
    route = "await_result";
  } else if (resultStatuses.has(status)) {
    route = status === "ready" && mathStatus === "verified" && observedFlags?.length === 0 && !hasDuplicateLink
      ? "ready_for_delivery"
      : "manual_review";
  }
  return {
    documentId,
    status,
    route,
    mathStatus,
    mathDiff: Number.isFinite(validation?.mathDiff) ? validation.mathDiff : null,
    flags: observedFlags?.filter((flag) => validationFlags.has(flag)) ?? [],
    errorCode: documentErrors.has(errorCode) ? errorCode : null,
  };
}

function documentResult(data) {
  if (typeof data?.id !== "string" || !safeId.test(data.id) ||
      !(pendingStatuses.has(data.status) || resultStatuses.has(data.status) || stoppedStatuses.has(data.status))) {
    throw new Error("FoliGrid returned an invalid document response.");
  }
  return routingResult(data.id, data.status, data.validation, data.errorCode, {
    deletionPending: data.deletionPending === true,
    duplicateOfDocId: data.duplicateOfDocId,
  });
}

export async function submitExtraction({ apiKey, parserId, fileUrl, filename, externalId, sync }) {
  const id = normalizeId(parserId, "parser");
  const body = { fileUrl: normalizeFileUrl(fileUrl) };
  const trimmedFilename = typeof filename === "string" ? filename.trim() : "";
  const reference = typeof externalId === "string" ? externalId.trim() : "";
  if (trimmedFilename) body.filename = trimmedFilename;
  if (Buffer.byteLength(reference, "utf8") > 512) throw new Error("Enter an external reference of up to 512 UTF-8 bytes.");
  if (reference) body.externalId = reference;
  if (sync != null && typeof sync !== "boolean") throw new Error("Choose a boolean value for Sync or leave it blank.");
  const query = sync == null ? "" : `?sync=${sync}`;
  const { status, data } = await request(apiKey, `/v1/parsers/${id}/extract${query}`, body);

  if (status === 202) {
    if (typeof data?.documentId !== "string" || !safeId.test(data.documentId) || !pendingStatuses.has(data.status)) {
      throw new Error("FoliGrid returned an invalid queue response.");
    }
    return routingResult(data.documentId, data.status);
  }
  if (status === 422 && data?.status !== "failed_preflight") {
    throw new Error("FoliGrid could not process this file. Check the file and plan limits. (HTTP 422)");
  }
  return documentResult(data);
}

const headerTextFields = [
  "vendor_name", "buyer_name", "invoice_number", "invoice_date", "due_date", "po_number", "po_date",
  "expected_delivery_date", "currency", "tax_treatment",
];
const headerNumberFields = ["subtotal", "tax_amount", "shipping", "discount", "withholding", "tip", "grand_total"];
const lineTextFields = ["sku", "description"];
const lineNumberFields = ["qty", "unit_price", "line_total", "tax_rate", "tax_amount"];
const linkOrFoliGridKey = /(?:\/\/|\b(?:www\.|mailto:|data:|rp_live_))/i;

function pickFields(record, apiKey, textFields, numberFields) {
  const fields = {};
  for (const key of textFields) {
    const value = record?.[key];
    if (typeof value === "string" && !linkOrFoliGridKey.test(value) && !value.includes(apiKey)) fields[key] = value;
  }
  for (const key of numberFields) {
    const value = record?.[key];
    if (Number.isFinite(value)) fields[key] = value;
  }
  return fields;
}

function extractedData(summary, apiKey) {
  if (!summary || typeof summary !== "object" || Array.isArray(summary) || summary._offloaded === true) return null;
  const headers = pickFields(summary, apiKey, headerTextFields, headerNumberFields);
  const lineItems = Array.isArray(summary.line_items)
    ? summary.line_items
      .map((item) => pickFields(item, apiKey, lineTextFields, lineNumberFields))
      .filter((item) => Object.keys(item).length > 0)
    : [];
  return { headers, lineItems };
}

export async function getDocument({ apiKey, documentId, includeExtractedData }) {
  const id = normalizeId(documentId, "document");
  const { data } = await request(apiKey, `/v1/documents/${id}`);
  const result = documentResult(data);
  if (result.documentId !== id) throw new Error("FoliGrid returned a result that did not match the requested document ID.");
  if (includeExtractedData === true) {
    result.extractedData = data.deletionPending !== true && resultStatuses.has(result.status)
      ? extractedData(data.extractedSummary, apiKey)
      : null;
  }
  return result;
}
