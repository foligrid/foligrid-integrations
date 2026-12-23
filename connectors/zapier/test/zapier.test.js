const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../index");

function createMockZ(handler) {
  return {
    request: handler,
    errors: {
      Error: class ZapierError extends Error {
        constructor(message, name, status) {
          super(message);
          this.name = name || "Error";
          this.status = status;
        }
      },
    },
  };
}

test("Zapier app exposes required triggers, creates, searches, and auth", () => {
  assert.equal(app.authentication.type, "custom");
  assert.ok(app.beforeRequest.length >= 1);
  assert.ok(app.triggers.new_verified_document);
  assert.ok(app.triggers.document_needs_review);
  assert.ok(app.creates.extract_document);
  assert.ok(app.searches.find_document);
});

test("addAuthHeader injects Bearer rp_live API key", () => {
  const req = app.beforeRequest[0](
    { url: "https://api.foligrid.com/v1/parsers", headers: {} },
    {},
    { authData: { apiKey: "rp_live_test_12345" } }
  );
  assert.equal(req.headers.Authorization, "Bearer rp_live_test_12345");
});

test("new_verified_document REST hook subscribe, perform, unsubscribe, and polling list", async () => {
  const trigger = app.triggers.new_verified_document;
  assert.equal(trigger.operation.type, "hook");

  const calls = [];
  const z = createMockZ(async (req) => {
    calls.push(req);
    if (req.method === "POST") {
      return { status: 201, json: { hookId: "hk_123", active: true } };
    }
    if (req.method === "DELETE") {
      return { status: 204, json: {} };
    }
    return { status: 200, json: { documents: [trigger.operation.sample] } };
  });

  const sub = await trigger.operation.performSubscribe(z, {
    targetUrl: "https://hooks.zapier.com/hooks/catch/1/abc",
    inputData: { parserId: "prs_1" },
    authData: { apiKey: "rp_live_abc" },
  });
  assert.equal(sub.hookId, "hk_123");
  assert.equal(calls[0].body.event, "document.ready");
  assert.equal(calls[0].body.parserId, "prs_1");

  const hookPayload = {
    id: "doc_hook_1",
    orgId: "org_acme",
    parserId: "prs_1",
    status: "ready",
    event: "document.ready",
    deliveryId: "whd_1",
    validation: { mathPassed: true, mathDiff: 0, minConfidence: 0.97, flags: [] },
    extractedSummary: { invoice_number: "INV-1001", grand_total: 250.0 },
    createdAt: "2026-12-22T12:00:00Z",
    updatedAt: "2026-12-22T12:00:02Z",
  };
  const hookItems = await trigger.operation.perform(z, {
    cleanedRequest: hookPayload,
  });
  assert.equal(hookItems.length, 1);
  assert.equal(hookItems[0].id, "doc_hook_1");
  assert.equal(hookItems[0].parserId, "prs_1");
  assert.equal(hookItems[0].status, "ready");
  assert.deepStrictEqual(hookItems[0].extractedSummary, {
    invoice_number: "INV-1001",
    grand_total: 250.0,
  });
  assert.equal(hookItems[0].event, "document.ready");
  assert.equal(hookItems[0].deliveryId, "whd_1");

  const listItems = await trigger.operation.performList(z, {
    inputData: { parserId: "prs_1" },
    authData: { apiKey: "rp_live_abc" },
  });
  assert.equal(listItems.length, 1);

  await trigger.operation.performUnsubscribe(z, {
    subscribeData: { hookId: "hk_123" },
    authData: { apiKey: "rp_live_abc" },
  });
  assert.equal(calls[2].method, "DELETE");
  assert.match(calls[2].url, /\/v1\/hooks\/hk_123$/);
});

test("document_needs_review subscribes to document.needs_review and handles unified Document hook payload", async () => {
  const trigger = app.triggers.document_needs_review;
  let capturedBody = null;
  const z = createMockZ(async (req) => {
    capturedBody = req.body;
    return { status: 201, json: { hookId: "hk_review", active: true } };
  });

  await trigger.operation.performSubscribe(z, {
    targetUrl: "https://hooks.zapier.com/hooks/catch/2/xyz",
    inputData: {},
    authData: {},
  });
  assert.equal(capturedBody.event, "document.needs_review");

  const reviewItems = await trigger.operation.perform(z, {
    cleanedRequest: {
      id: "doc_hook_review_1",
      orgId: "org_acme",
      parserId: "prs_1",
      status: "needs_review",
      event: "document.needs_review",
      deliveryId: "whd_2",
      validation: { mathPassed: false, mathDiff: 5.0, minConfidence: 0.9, flags: ["MATH_MISMATCH"] },
      extractedSummary: { invoice_number: "INV-99", grand_total: 105.0 },
      createdAt: "2026-12-22T12:10:00Z",
      updatedAt: "2026-12-22T12:10:02Z",
    },
  });
  assert.equal(reviewItems.length, 1);
  assert.equal(reviewItems[0].id, "doc_hook_review_1");
  assert.equal(reviewItems[0].parserId, "prs_1");
  assert.equal(reviewItems[0].status, "needs_review");
  assert.equal(reviewItems[0].extractedSummary.invoice_number, "INV-99");
});

test("extract_document posts to /v1/parsers/{id}/extract", async () => {
  let capturedReq = null;
  const z = createMockZ(async (req) => {
    capturedReq = req;
    return {
      status: 202,
      json: { documentId: "doc_999", status: "queued" },
    };
  });

  const res = await app.creates.extract_document.operation.perform(z, {
    inputData: {
      parserId: "prs_ap_invoice",
      fileUrl: "https://example.com/inv.pdf",
      filename: "inv.pdf",
      sync: true,
    },
    authData: {},
  });
  assert.equal(res.documentId, "doc_999");
  assert.equal(capturedReq.method, "POST");
  assert.match(capturedReq.url, /\/v1\/parsers\/prs_ap_invoice\/extract$/);
  assert.equal(capturedReq.body.fileUrl, "https://example.com/inv.pdf");
});

test("find_document queries /v1/documents with invoice_number", async () => {
  let capturedReq = null;
  const z = createMockZ(async (req) => {
    capturedReq = req;
    return {
      status: 200,
      json: { documents: [app.searches.find_document.operation.sample] },
    };
  });

  const docs = await app.searches.find_document.operation.perform(z, {
    inputData: { invoice_number: "INV-2026-0412", status: "ready" },
    authData: {},
  });
  assert.equal(docs.length, 1);
  assert.equal(capturedReq.params.invoice_number, "INV-2026-0412");
  assert.equal(capturedReq.params.status, "ready");
});
