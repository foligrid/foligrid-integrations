import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { createDemoFetch, samples } from "./sample-invoices.mjs";

const apiOrigin = "https://api.foligrid.com";
const pending = new Set(["queued", "processing"]);
const failed = new Set(["rejected_duplicate", "failed_preflight", "failed"]);
const safeId = (value) => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

class ExampleError extends Error {}

async function request(fetchImpl, apiKey, signal, path, method, body) {
  const operation = method === "POST" ? "Submit extraction" : "Read document";
  let response;
  try {
    response = await fetchImpl(new URL(path, apiOrigin), {
      method,
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
      headers: {
        Accept: "application/json",
        ...(apiKey && { Authorization: `Bearer ${apiKey}` }),
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ExampleError(`${operation} failed or timed out.`);
  }

  const expected = method === "POST" ? [200, 202, 422] : [200];
  if (!expected.includes(response.status)) {
    await response.body?.cancel().catch(() => {});
    throw new ExampleError(`${operation} returned HTTP ${response.status}.`);
  }

  try {
    return { httpStatus: response.status, data: await response.json() };
  } catch {
    throw new ExampleError(`${operation} did not return readable JSON.`);
  }
}

export async function extractInvoice({ parserId, apiKey, sample, fetchImpl, pollIntervalMs = 3_000 }) {
  if (!safeId(parserId)) {
    throw new ExampleError("Set FOLIGRID_PARSER_ID to the ID of an active invoice parser.");
  }
  const filename = samples.get(sample);
  if (!filename) {
    throw new ExampleError("Choose balanced or discrepancy.");
  }

  const signal = AbortSignal.timeout(120_000);
  const submission = await request(fetchImpl, apiKey, signal, `/v1/parsers/${parserId}/extract?sync=false`, "POST", {
    fileUrl: `https://foligrid.com/samples/${filename}`,
    filename,
  });

  const { httpStatus, data } = submission;
  if (httpStatus === 422 && data?.status !== "failed_preflight") {
    throw new ExampleError("Submit extraction returned HTTP 422.");
  }
  if (httpStatus !== 202) {
    if (!safeId(data?.id) || pending.has(data.status)) {
      throw new ExampleError("Expected an immediate terminal document.");
    }
    return summarize(data, sample);
  }

  const documentId = data?.documentId;
  if (!safeId(documentId) || !pending.has(data.status)) {
    throw new ExampleError("Expected a document ID and a pending status in the queue response.");
  }

  try {
    for (let attempt = 0; attempt < 30; attempt++) {
      await wait(pollIntervalMs, undefined, { signal });
      // Keep authenticated requests on the fixed API origin.
      const { data: document } = await request(fetchImpl, apiKey, signal, `/v1/documents/${documentId}`, "GET");
      if (document?.id !== documentId) {
        throw new ExampleError("The response did not match the queued document.");
      }
      if (!pending.has(document.status)) {
        return summarize(document, sample);
      }
    }
  } catch (error) {
    const message = error instanceof ExampleError ? error.message : "Polling timed out.";
    throw new ExampleError(`${message} Check document ${documentId} before submitting again.`);
  }
  throw new ExampleError(`Reached the poll limit. Check document ${documentId} before submitting again.`);
}

function summarize(document, sample) {
  const { id, status, validation, extractedSummary } = document;
  if (status !== "ready" && status !== "needs_review" && !failed.has(status)) {
    throw new ExampleError("The API returned an unexpected document status.");
  }

  const flags = Array.isArray(validation?.flags) ? validation.flags : null;
  const invoice = extractedSummary && {
    invoiceNumber: extractedSummary.invoice_number,
    currency: extractedSummary.currency,
    printedTotal: extractedSummary.grand_total,
    lineItemCount: Array.isArray(extractedSummary.line_items) ? extractedSummary.line_items.length : null,
  };
  const verified = validation?.mathStatus === "verified" && flags?.length === 0;
  let route = "stop";
  if (status === "ready" || status === "needs_review") {
    route = status === "ready" && verified ? "ready_for_delivery" : "manual_review";
  }

  return {
    sample,
    documentId: id,
    status,
    route,
    mathStatus: validation?.mathStatus ?? null,
    mathDiff: validation?.mathDiff ?? null,
    flags,
    creditsCharged: document.creditsCharged,
    invoice: invoice ?? null,
  };
}

const usage = `Usage:
  node invoice-extraction.mjs
  node invoice-extraction.mjs --live balanced|discrepancy

With no arguments, both demos run offline. Live mode processes one sample in
your workspace and may use extraction credits. Set FOLIGRID_PARSER_ID and
FOLIGRID_API_KEY in your environment.`;

async function main(args) {
  if (args.length === 0) {
    const fetchImpl = createDemoFetch();
    const results = [];
    for (const sample of samples.keys()) {
      results.push(await extractInvoice({ parserId: "prs_demo", sample, fetchImpl, pollIntervalMs: 0 }));
    }
    console.log(JSON.stringify(results, null, 2));
    return;
  }

  const [mode, sample] = args;
  if (args.length === 1 && mode === "--help") {
    console.log(usage);
    return;
  }
  if (args.length !== 2 || mode !== "--live" || !samples.has(sample)) {
    throw new ExampleError(usage);
  }
  const apiKey = process.env.FOLIGRID_API_KEY?.trim();
  if (!apiKey) {
    throw new ExampleError("Set FOLIGRID_API_KEY to an organization API key.");
  }
  console.error("Live mode creates a document in your workspace and may use extraction credits.");
  const result = await extractInvoice({ parserId: process.env.FOLIGRID_PARSER_ID, apiKey, sample, fetchImpl: fetch });
  console.log(JSON.stringify([result], null, 2));
  if (result.route === "stop") process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof ExampleError ? error.message : "Extraction example failed.");
    process.exitCode = 1;
  });
}
