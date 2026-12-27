const test = require("node:test");
const assert = require("node:assert/strict");
const { json } = require("node:stream/consumers");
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
  assert.equal(app.flags.cleanInputData, true);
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
  assert.equal(req.redirect, "error");
});

test("connection setup uses the official API and never includes parts of the key in the label", async () => {
  const authData = {
    apiKey: "rp_live_fixture",
    baseUrl: "https://other.example",
  };
  assert.deepEqual(app.authentication.fields.map((field) => field.key), ["apiKey"]);
  assert.equal(app.authentication.connectionLabel, undefined);

  const z = createMockZ(async (req) => {
    assert.equal(req.url, "https://api.foligrid.com/v1/parsers");
    assert.equal(req.raw, true);
    return new Response(JSON.stringify({ parsers: [] }));
  });
  assert.deepEqual(await app.authentication.test(z, { authData }), { authenticated: true });
});

test("addAuthHeader keeps the key off requests outside the official HTTPS origin", () => {
  const urls = [
    "http://api.foligrid.com/v1/parsers",
    "blob:https://api.foligrid.com/v1/parsers",
    "https://api.foligrid.com:8443/v1/parsers",
    "https://attached.api.foligrid.com/v1/parsers",
    "https://api.foligrid.com.other.example/v1/parsers",
    "https://api.foligrid.com@other.example/v1/parsers",
    "https://username@api.foligrid.com/v1/parsers",
    "/v1/parsers",
  ];
  for (const url of urls) {
    const request = app.beforeRequest[0]({ url, headers: {} }, {}, {
      authData: { apiKey: "rp_live_fixture", baseUrl: url },
    });
    assert.equal(request.headers.Authorization, undefined, url);
  }
});

test("new_verified_document REST hook subscribe, perform, unsubscribe, and polling list", async () => {
  const trigger = app.triggers.new_verified_document;
  assert.equal(trigger.operation.type, "hook");

  const calls = [];
  const z = createMockZ(async (req) => {
    calls.push(req);
    if (req.method === "POST") {
      calls[0].body = await json(req.body);
      return {
        status: 201,
        json: async () => ({ hookId: "hk_123", active: true, secret: "whsec_fixture" }),
      };
    }
    if (req.method === "DELETE") {
      return { status: 204, json: {} };
    }
    return { status: 200, json: async () => ({ documents: [trigger.operation.sample] }) };
  });

  const sub = await trigger.operation.performSubscribe(z, {
    targetUrl: "https://hooks.zapier.com/hooks/catch/1/abc",
    inputData: { parserId: "prs_1" },
    authData: { apiKey: "rp_live_abc" },
  });
  assert.deepEqual(sub, { hookId: "hk_123", active: true });
  assert.equal(calls[0].body.event, "document.ready");
  assert.equal(calls[0].body.parserId, "prs_1");

  const hookPayload = {
    id: "doc_hook_1",
    orgId: "org_acme",
    parserId: "prs_1",
    status: "ready",
    event: "document.ready",
    deliveryId: "whd_1",
    validation: { mathPassed: true, mathStatus: "verified", mathDiff: 0, minConfidence: 0.97, flags: [] },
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
    capturedBody = await json(req.body);
    return { status: 201, json: async () => ({ hookId: "hk_review", active: true }) };
  });

  await trigger.operation.performSubscribe(z, {
    targetUrl: "https://hooks.zapier.com/hooks/catch/2/xyz",
    inputData: { parserId: "" },
    authData: {},
  });
  assert.equal(capturedBody.event, "document.needs_review");
  assert.equal(capturedBody.parserId, null);

  const reviewItems = await trigger.operation.perform(z, {
    cleanedRequest: {
      id: "doc_hook_review_1",
      orgId: "org_acme",
      parserId: "prs_1",
      status: "needs_review",
      event: "document.needs_review",
      deliveryId: "whd_2",
      validation: { mathPassed: false, mathStatus: "failed", mathDiff: 5.0, minConfidence: 0.9, flags: ["MATH_MISMATCH"] },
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
      json: async () => ({ documentId: "doc_999", status: "queued" }),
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
  assert.equal(capturedReq.params.sync, "true");
  assert.deepEqual(await json(capturedReq.body), {
    fileUrl: "https://example.com/inv.pdf",
    filename: "inv.pdf",
  });
});

test("extract_document leaves the sync field unset by default", () => {
  const field = app.creates.extract_document.operation.inputFields.find(({ key }) => key === "sync");
  assert.equal(field.required, false);
  assert.equal(field.default, undefined);
});

test("find_document queries /v1/documents with invoice_number", async () => {
  let capturedReq = null;
  const z = createMockZ(async (req) => {
    capturedReq = req;
    return {
      status: 200,
      json: async () => ({ documents: [app.searches.find_document.operation.sample] }),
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

test("extract_document rejects malformed parserId before issuing HTTP requests", async () => {
  let called = false;
  const z = createMockZ(async () => {
    called = true;
    return { status: 200, json: async () => ({}) };
  });
  for (const badId of ["../documents", "a/b", "..", "", "   ", 123]) {
    await assert.rejects(
      app.creates.extract_document.operation.perform(z, {
        inputData: { parserId: badId, fileUrl: "https://example.com/inv.pdf" },
        authData: {},
      }),
      (err) => err.name === "INVALID_PARSER_ID" && err.status === 400
    );
  }
  assert.equal(called, false);
});

test("rest_hook validates parserId/hookId and treats 404/empty unsubscribe as idempotent", async () => {
  const trigger = app.triggers.new_verified_document;
  let calls = 0;
  let capturedBody = null;
  const z = createMockZ(async (req) => {
    calls += 1;
    if (req.method === "POST") {
      capturedBody = await json(req.body);
      return { status: 201, json: async () => ({ hookId: "hk_valid", active: true }) };
    }
    if (req.url.endsWith("/hk_gone")) {
      return { status: 404, text: async () => "" };
    }
    if (req.url.endsWith("/hk_forbidden")) {
      return {
        status: 403,
        throwForStatus() {
          throw new Error("HTTP 403");
        },
      };
    }
    return { status: 204 };
  });

  await trigger.operation.performSubscribe(z, {
    targetUrl: "https://hooks.zapier.com/hooks/catch/1/abc",
    inputData: { parserId: "   " },
    authData: {},
  });
  assert.equal(capturedBody.parserId, null);

  const callsBeforeInvalid = calls;
  await assert.rejects(
    trigger.operation.performSubscribe(z, {
      targetUrl: "https://hooks.zapier.com/hooks/catch/1/abc",
      inputData: { parserId: "../parsers" },
      authData: {},
    }),
    (err) => err.name === "INVALID_PARSER_ID" && err.status === 400
  );
  await assert.rejects(
    trigger.operation.performUnsubscribe(z, { subscribeData: { hookId: "../hooks/other" }, authData: {} }),
    (err) => err.name === "INVALID_HOOK_ID" && err.status === 400
  );
  assert.equal(calls, callsBeforeInvalid);

  assert.deepEqual(await trigger.operation.performUnsubscribe(z, { subscribeData: {}, authData: {} }), {});
  assert.deepEqual(await trigger.operation.performUnsubscribe(z, { subscribeData: { hookId: "   " }, authData: {} }), {});
  assert.deepEqual(await trigger.operation.performUnsubscribe(z, { subscribeData: { hookId: "hk_gone" }, authData: {} }), {});
  await assert.rejects(
    trigger.operation.performUnsubscribe(z, { subscribeData: { hookId: "hk_forbidden" }, authData: {} }),
    /403/
  );
});

test("find_document and trigger performList trim valid parserId and reject invalid values before HTTP", async () => {
  const seenParams = [];
  const z = createMockZ(async (req) => {
    seenParams.push(req.params);
    return { status: 200, json: async () => ({ documents: [] }) };
  });

  await app.searches.find_document.operation.perform(z, { inputData: { parserId: "  prs_ok_1  " } });
  await app.triggers.new_verified_document.operation.performList(z, { inputData: { parserId: "  prs_ok_2  " } });
  await app.triggers.document_needs_review.operation.performList(z, { inputData: { parserId: "  prs_ok_3  " } });
  await app.searches.find_document.operation.perform(z, { inputData: { parserId: "   " } });
  assert.deepEqual(seenParams.map((p) => p.parserId), ["prs_ok_1", "prs_ok_2", "prs_ok_3", undefined]);

  const countAfterValid = seenParams.length;
  for (const bad of ["../admin", 123]) {
    await assert.rejects(
      app.searches.find_document.operation.perform(z, { inputData: { parserId: bad } }),
      (err) => err.name === "INVALID_PARSER_ID" && err.status === 400
    );
    await assert.rejects(
      app.triggers.new_verified_document.operation.performList(z, { inputData: { parserId: bad } }),
      (err) => err.name === "INVALID_PARSER_ID" && err.status === 400
    );
    await assert.rejects(
      app.triggers.document_needs_review.operation.performList(z, { inputData: { parserId: bad } }),
      (err) => err.name === "INVALID_PARSER_ID" && err.status === 400
    );
  }
  assert.equal(seenParams.length, countAfterValid);
});
