import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";

const apiKey = "rp_live_synthetic_key_for_tests_only";
const fileUrl = "https://files.example.com/invoice.pdf?Signature=synthetic%2Btoken&Expires=4";
const parserId = "prs_demo";
const documentId = "doc_example";
const extractionProps = { apiKey, fileUrl, parserId };
const lookupProps = { apiKey, documentId };

async function loadAction(name) {
  const moduleUrl = new URL(`../actions/${name}/${name}.mjs`, import.meta.url);
  assert.ok(existsSync(moduleUrl), `Expected an action module for ${name}`);
  return (await import(moduleUrl)).default;
}

async function run(name, props) {
  const action = await loadAction(name);
  return action.run.call(props, { $: {} });
}

function document(overrides = {}) {
  return {
    id: documentId,
    orgId: "org_demo",
    parserId,
    source: "api",
    status: "ready",
    errorCode: null,
    pageCount: 1,
    creditsCharged: 1,
    freeReparsesUsed24h: 0,
    createdAt: "2026-12-18T12:00:00Z",
    updatedAt: "2026-12-18T12:00:02Z",
    validation: { mathStatus: "verified", mathPassed: true, mathDiff: 0, minConfidence: 1, flags: [] },
    extractedSummary: {
      vendor_name: "Northstar Supply",
      vendor_tax_id: "synthetic tax ID",
      invoice_number: "INV-0418",
      invoice_date: "2026-12-18",
      po_number: "PO-2308",
      currency: "USD",
      subtotal: 250,
      tax_amount: 0,
      grand_total: 277,
      internal_custom_field: "synthetic private attribute",
      source_url: fileUrl,
      line_items: [
        { sku: "BX-80", description: "Shipping boxes", qty: 80, unit_price: 1.5, line_total: 120, raw: fileUrl },
        { sku: "MARKER", description: `See ${fileUrl}`, qty: 1, unit_price: 130, line_total: 130 },
        { sku: "API", description: apiKey, qty: 0, unit_price: 0, line_total: 0 },
      ],
    },
    gcsRawPath: "synthetic/source/path",
    bboxes: { invoice_number: [] },
    ...overrides,
  };
}

function mockFetch(t, response) {
  return t.mock.method(globalThis, "fetch", async () => response);
}

test("exposes Pipedream actions with secret credentials and an opt-in for extracted data", async () => {
  const extract = await loadAction("extract-document");
  const get = await loadAction("get-document");
  assert.equal(extract.key, "foligrid-extract-document");
  assert.equal(get.key, "foligrid-get-document");
  for (const component of [extract, get]) {
    assert.equal(component.type, "action");
    assert.equal(component.props.apiKey.type, "string");
    assert.equal(component.props.apiKey.secret, true);
  }
  assert.equal(extract.props.fileUrl.secret, true);
  assert.equal(get.props.includeExtractedData.default, false);
});

test("submits a signed URL intact to the fixed extraction endpoint and returns only queued metadata", async (t) => {
  const request = mockFetch(t, Response.json({ documentId, status: "queued", pollUrl: fileUrl }, { status: 202 }));

  const result = await run("extract-document", {
    ...extractionProps,
    sync: false,
    filename: " invoice.pdf ",
    externalId: " erp-ref ",
  });

  assert.deepEqual(result, {
    documentId, status: "queued", route: "await_result", mathStatus: null, mathDiff: null, flags: [], errorCode: null,
  });
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(String(url), "https://api.foligrid.com/v1/parsers/prs_demo/extract?sync=false");
  assert.equal(options.method, "POST");
  assert.equal(options.headers.Authorization, `Bearer ${apiKey}`);
  assert.equal(options.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(options.body), { fileUrl, filename: "invoice.pdf", externalId: "erp-ref" });
});

test("leaves extraction mode to the API when Sync is unset", async (t) => {
  const request = mockFetch(t, Response.json(document()));
  const result = await run("extract-document", extractionProps);
  assert.equal(String(request.mock.calls[0].arguments[0]), "https://api.foligrid.com/v1/parsers/prs_demo/extract");
  assert.deepEqual(JSON.parse(request.mock.calls[0].arguments[1].body), { fileUrl });
  assert.deepEqual(result, {
    documentId, status: "ready", route: "ready_for_delivery", mathStatus: "verified", mathDiff: 0, flags: [], errorCode: null,
  });
});

test("normalizes synchronous failed preflight to the stop route", async (t) => {
  const request = mockFetch(t, Response.json(document({
    status: "failed_preflight",
    errorCode: "PASSWORD_PROTECTED",
    validation: { mathStatus: "insufficient_data", mathPassed: false, mathDiff: 0, minConfidence: 0, flags: [] },
  }), { status: 422 }));
  const result = await run("extract-document", { ...extractionProps, sync: true });
  assert.equal(String(request.mock.calls[0].arguments[0]), "https://api.foligrid.com/v1/parsers/prs_demo/extract?sync=true");
  assert.equal(result.route, "stop");
  assert.equal(result.documentId, documentId);
  assert.equal(result.errorCode, "PASSWORD_PROTECTED");
});

test("retrieves the queued ID from FoliGrid with no file URL or extraction body", async (t) => {
  const request = mockFetch(t, Response.json(document({ status: "processing", extractedSummary: undefined })));
  const result = await run("get-document", { ...lookupProps, documentId: ` ${documentId} `, pollUrl: fileUrl });
  assert.equal(result.route, "await_result");
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(String(url), "https://api.foligrid.com/v1/documents/doc_example");
  assert.equal(options.method, "GET");
  assert.equal(options.headers.Authorization, `Bearer ${apiKey}`);
  assert.equal(options.body, undefined);
});

for (const [label, documentOverrides, route] of [
  ["ready with missing validation", { validation: undefined }, "manual_review"],
  ["ready with legacy mathPassed", { validation: { mathPassed: true, flags: [] } }, "manual_review"],
  ["ready with math disabled", { validation: { mathStatus: "not_applicable", flags: [] } }, "manual_review"],
  ["ready with missing flags", { validation: { mathStatus: "verified" } }, "manual_review"],
  ["ready with an unknown flag", { validation: { mathStatus: "verified", flags: [fileUrl] } }, "manual_review"],
  ["ready with a known flag", { validation: { mathStatus: "verified", flags: ["LOW_CONFIDENCE"] } }, "manual_review"],
  ["explicit review despite verified math", { status: "needs_review" }, "manual_review"],
  ["ready with deletion pending", { deletionPending: true }, "stop"],
  ["ready with linked duplicate", { duplicateOfDocId: "doc_orig_1" }, "manual_review"],
  ["rejected duplicate", { status: "rejected_duplicate" }, "stop"],
  ["failed extraction", { status: "failed" }, "stop"],
]) {
  test(`routes ${label} to ${route}`, async (t) => {
    mockFetch(t, Response.json(document(documentOverrides)));
    const result = await run("get-document", lookupProps);
    assert.equal(result.route, route);
    assert.ok(!JSON.stringify(result).includes(fileUrl));
  });
}

test("withholds extracted values and stops when deletionPending is true", async (t) => {
  mockFetch(t, Response.json(document({ deletionPending: true })));
  const result = await run("get-document", { ...lookupProps, includeExtractedData: true });
  assert.equal(result.route, "stop");
  assert.equal(result.extractedData, null);
});

test("keeps extracted values out of Get Document by default", async (t) => {
  mockFetch(t, Response.json(document()));
  assert.deepEqual(await run("get-document", lookupProps), {
    documentId, status: "ready", route: "ready_for_delivery", mathStatus: "verified", mathDiff: 0, flags: [], errorCode: null,
  });
});

test("returns selected invoice headers and line items when Get Document opts in", async (t) => {
  mockFetch(t, Response.json(document({
    status: "needs_review",
    validation: { mathStatus: "failed", mathPassed: false, mathDiff: 12, minConfidence: 1, flags: ["MATH_MISMATCH"] },
  })));
  assert.deepEqual(await run("get-document", { ...lookupProps, includeExtractedData: true }), {
    documentId, status: "needs_review", route: "manual_review", mathStatus: "failed", mathDiff: 12,
    flags: ["MATH_MISMATCH"], errorCode: null,
    extractedData: {
      headers: {
        vendor_name: "Northstar Supply", invoice_number: "INV-0418", invoice_date: "2026-12-18",
        po_number: "PO-2308", currency: "USD", subtotal: 250, tax_amount: 0, grand_total: 277,
      },
      lineItems: [
        { sku: "BX-80", description: "Shipping boxes", qty: 80, unit_price: 1.5, line_total: 120 },
        { sku: "MARKER", qty: 1, unit_price: 130, line_total: 130 },
        { sku: "API", qty: 0, unit_price: 0, line_total: 0 },
      ],
    },
  });
});

test("includes supported purchase order fields on request", async (t) => {
  mockFetch(t, Response.json(document({ extractedSummary: {
    buyer_name: "Example buyer", po_date: "2026-12-18", expected_delivery_date: "2026-12-30",
    line_items: [{ sku: "FG-12", qty: 1.5 }, null],
  } })));
  const result = await run("get-document", { ...lookupProps, includeExtractedData: true });
  assert.deepEqual(result.extractedData, {
    headers: { buyer_name: "Example buyer", po_date: "2026-12-18", expected_delivery_date: "2026-12-30" },
    lineItems: [{ sku: "FG-12", qty: 1.5 }],
  });
});

test("withholds extracted values while processing even when opted in", async (t) => {
  mockFetch(t, Response.json(document({ status: "processing" })));
  const result = await run("get-document", { ...lookupProps, includeExtractedData: true });
  assert.equal(result.extractedData, null);
});

test("rejects invalid input before sending an authenticated request", async (t) => {
  const request = mockFetch(t, new Response());
  for (const props of [
    { parserId: "../documents" },
    { apiKey: "synthetic\r\nX-Other-Header: injected" },
    { fileUrl: "http://files.example.com/secret.pdf" },
    { fileUrl: "https://user:secret@files.example.com/invoice.pdf" },
    { fileUrl: "https:///files.example.com/invoice.pdf" },
    { fileUrl: `${fileUrl}#fragment` },
    { externalId: "€".repeat(171) },
    { sync: "true" },
  ]) {
    await assert.rejects(run("extract-document", { ...extractionProps, ...props }), /^Error: (Enter|Choose)/);
  }
  await assert.rejects(run("get-document", { ...lookupProps, documentId: "doc_example?ignored=true" }), /valid FoliGrid document ID/);
  assert.equal(request.mock.callCount(), 0);
});

test("rejects a file URL with an empty userinfo delimiter", async (t) => {
  const request = mockFetch(t, Response.json(document()));
  await assert.rejects(run("extract-document", {
    ...extractionProps, fileUrl: "https://@files.example.com/invoice.pdf",
  }), /without credentials/);
  assert.equal(request.mock.callCount(), 0);
});

for (const [action, props, status, help] of [
  ["extract-document", extractionProps, 401, /check the FoliGrid API key/i],
  ["extract-document", extractionProps, 403, /extract.*documents:write/],
  ["get-document", lookupProps, 403, /documents:read/],
  ["extract-document", extractionProps, 404, /parser ID/],
  ["get-document", lookupProps, 404, /document ID/],
  ["extract-document", extractionProps, 422, /file and plan limits/],
  ["get-document", lookupProps, 429, /rate limit/i],
  ["get-document", lookupProps, 503, /temporarily unavailable/i],
]) {
  test(`${action} reports HTTP ${status} with safe guidance`, async (t) => {
    const request = mockFetch(t, Response.json({ error: { code: apiKey, message: fileUrl } }, {
      status, headers: { "X-Debug": apiKey },
    }));
    await assert.rejects(run(action, props), (error) => (
      help.test(error.message) && !error.message.includes(fileUrl) && !error.message.includes(apiKey) && !error.cause
    ));
    assert.equal(request.mock.callCount(), 1);
  });
}

test("rejects a malformed response without exporting its body", async (t) => {
  mockFetch(t, new Response(`${fileUrl} ${apiKey}`, { status: 200 }));
  await assert.rejects(run("get-document", lookupProps), /^Error: FoliGrid returned unreadable JSON\.$/);
});

test("rejects an unexpected queued response", async (t) => {
  mockFetch(t, Response.json({ documentId, status: "ready", pollUrl: fileUrl }, { status: 202 }));
  await assert.rejects(run("extract-document", extractionProps), /invalid queue response/);
});

test("rejects a mismatched document ID", async (t) => {
  mockFetch(t, Response.json(document({ id: "doc_unexpected" })));
  await assert.rejects(run("get-document", lookupProps), /did not match the requested document ID/);
});

test("rejects an unfamiliar status instead of reporting delivery readiness", async (t) => {
  mockFetch(t, Response.json(document({ status: fileUrl })));
  await assert.rejects(run("get-document", lookupProps), /^Error: FoliGrid returned an invalid document response\.$/);
});

test("sanitizes a network error without retrying extraction", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async () => { throw new Error(`${fileUrl} ${apiKey}`); });
  await assert.rejects(run("extract-document", extractionProps), (error) => (
    /could not reach FoliGrid/i.test(error.message) && !error.message.includes(fileUrl) && !error.message.includes(apiKey) && !error.cause
  ));
  assert.equal(request.mock.callCount(), 1);
});

test("never follows an authenticated redirect, even on the same origin", async (t) => {
  const urls = [];
  const server = createServer((req, res) => {
    urls.push(req.url);
    if (req.url === "/first") {
      res.writeHead(302, { Location: "/redirect-target" });
      res.end();
    } else {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(document()));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const nativeFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (url, options) => nativeFetch(`http://127.0.0.1:${server.address().port}/first`, options));

  await assert.rejects(run("get-document", lookupProps), /could not reach FoliGrid/i);
  assert.deepEqual(urls, ["/first"]);
});
