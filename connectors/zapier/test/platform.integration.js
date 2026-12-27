const assert = require("node:assert/strict");
const { after, afterEach, before, test } = require("node:test");
const nock = require("nock");
const { createAppHandler, createAppTester } = require("zapier-platform-core");
const app = require("../index");
const { API_ORIGIN } = require("../authentication");

const authData = {
  apiKey: "rp_live_platform_fixture",
  baseUrl: "https://unexpected.example",
};
const trigger = app.triggers.new_verified_document.operation;
const needsReview = app.triggers.document_needs_review.operation;
const extraction = app.creates.extract_document.operation;
const search = app.searches.find_document.operation;
const handler = createAppHandler(app);
const appTester = createAppTester(app);

const readyPayload = {
  event: "document.ready",
  deliveryId: "wh_ready_fixture",
  id: "doc_ready_fixture",
  orgId: "org_acme",
  parserId: "prs_fixture",
  status: "ready",
  validation: { mathPassed: true, mathStatus: "verified", mathDiff: 0, minConfidence: 0.96, flags: [] },
  extractedSummary: { invoice_number: "INV-42", grand_total: 250 },
  createdAt: "2026-12-20T12:00:00Z",
  updatedAt: "2026-12-20T12:00:04Z",
};
const reviewPayload = {
  event: "document.needs_review",
  deliveryId: "wh_review_fixture",
  id: "doc_review_fixture",
  orgId: "org_acme",
  parserId: "prs_fixture",
  status: "needs_review",
  validation: { mathPassed: false, mathStatus: "failed", mathDiff: 5, minConfidence: 0.96, flags: ["MATH_MISMATCH"] },
  extractedSummary: { invoice_number: "INV-43", grand_total: 200 },
  createdAt: "2026-12-20T12:15:00Z",
  updatedAt: "2026-12-20T12:15:05Z",
};

const queuedResult = {
  documentId: "doc_queued_fixture",
  status: "queued",
  pollUrl: "https://unexpected.example/v1/documents/doc_queued_fixture",
};
const documentDetails = {
  id: queuedResult.documentId,
  orgId: "org_acme",
  parserId: "prs_fixture",
  externalId: "order_42",
  source: "api",
  status: "ready",
  errorCode: null,
  pageCount: 2,
  creditsCharged: 2,
  freeReparsesUsed24h: 0,
  validation: readyPayload.validation,
  extractedSummary: readyPayload.extractedSummary,
  createdAt: "2026-12-20T12:00:00Z",
  updatedAt: "2026-12-20T12:00:04Z",
};

before(() => nock.disableNetConnect());
afterEach(() => nock.cleanAll());
after(() => nock.enableNetConnect());

test("Zapier Core validates the integration definition", async () => {
  const { results } = await handler({ command: "validate" });
  assert.deepEqual(results, []);
});

const parserFieldChoicesMethod = (operationPath, operation) => {
  const index = operation.inputFields.findIndex(({ key }) => key === "parserId");
  return `${operationPath}.inputFields.${index}.choices.perform`;
};

const extractionParserChoices = parserFieldChoicesMethod("creates.extract_document.operation", extraction);

test("Zapier Core fills each Parser dropdown from the active parsers endpoint", async () => {
  const parsers = [
    { id: "prs_invoice", name: "AP Invoices", inboundAddress: "private-fixture@in.foligrid.com" },
    { id: "prs_po", name: "Purchase Orders" },
  ];
  for (const [operationPath, operation, required] of [
    ["triggers.new_verified_document.operation", trigger, false],
    ["triggers.document_needs_review.operation", needsReview, false],
    ["creates.extract_document.operation", extraction, true],
    ["searches.find_document.operation", search, false],
  ]) {
    const field = operation.inputFields.find(({ key }) => key === "parserId");
    assert.equal(field.label, "Parser");
    assert.equal(field.required, required);
    const api = nock(API_ORIGIN, {
      reqheaders: { authorization: `Bearer ${authData.apiKey}` },
    })
      .get("/v1/parsers")
      .query({ status: "active" })
      .reply(200, { parsers });

    const logs = [];
    const { results } = await handler({
      command: "execute",
      method: parserFieldChoicesMethod(operationPath, operation),
      bundle: { authData, meta: { isFillingDynamicDropdown: true } },
      customLogger: (message, data) => logs.push({ message, data }),
    });
    assert.deepEqual(results, {
      results: [
        { id: "prs_invoice", label: "AP Invoices" },
        { id: "prs_po", label: "Purchase Orders" },
      ],
    });
    assert.ok(logs.some(({ data }) => data.log_type === "http"));
    assert.doesNotMatch(JSON.stringify(logs), /private-fixture|rp_live_platform_fixture/);
    api.done();
  }
});

test("Zapier Core returns no parser options for an empty organization", async () => {
  const api = nock(API_ORIGIN)
    .get("/v1/parsers")
    .query({ status: "active" })
    .reply(200, { parsers: [] });

  const { results } = await handler({ command: "execute", method: extractionParserChoices, bundle: { authData } });
  assert.deepEqual(results, { results: [] });
  api.done();
});

test("Zapier Core only returns a connection check and omits parser configuration from logs", async () => {
  const api = nock(API_ORIGIN, {
    reqheaders: { authorization: `Bearer ${authData.apiKey}` },
  })
    .get("/v1/parsers")
    .query({ status: "active" })
    .reply(200, { parsers: [{ id: "prs_fixture", inboundAddress: "private-auth-fixture@in.foligrid.com" }] });

  const logs = [];
  const { results } = await handler({
    command: "execute",
    method: "authentication.test",
    bundle: { authData },
    customLogger: (message, data) => logs.push({ message, data }),
  });
  assert.deepEqual(results, { authenticated: true });
  assert.ok(logs.some(({ data }) => data.log_type === "http"));
  assert.doesNotMatch(JSON.stringify(logs), /private-auth-fixture|rp_live_platform_fixture/);
  api.done();
});

test("Zapier Core reports a failed connection check without returning the API error body", async () => {
  const api = nock(API_ORIGIN)
    .get("/v1/parsers")
    .query({ status: "active" })
    .reply(403, { error: "private-auth-error-fixture", code: "FORBIDDEN" });

  const logs = [];
  await assert.rejects(handler({
    command: "execute",
    method: "authentication.test",
    bundle: { authData },
    customLogger: (message, data) => logs.push({ message, data }),
  }), /Authentication failed with status 403/);
  assert.ok(logs.some(({ data }) => data.log_type === "http"));
  assert.doesNotMatch(JSON.stringify(logs), /private-auth-error-fixture|rp_live_platform_fixture/);
  api.done();
});

test("Zapier Core surfaces a permission error when loading parser options", async () => {
  const api = nock(API_ORIGIN)
    .get("/v1/parsers")
    .query({ status: "active" })
    .reply(403, { error: "api key does not have the required scope", code: "FORBIDDEN" });

  await assert.rejects(handler({ command: "execute", method: extractionParserChoices, bundle: { authData } }), /403/);
  api.done();
});

test("Zapier Core registers, previews, delivers, and removes a document.ready subscription", async () => {
  const targetUrl = "https://hooks.zapier.com/hooks/catch/123/callback-fixture";
  const parserId = readyPayload.parserId;
  const document = { ...documentDetails, id: readyPayload.id, source: "email" };
  const api = nock(API_ORIGIN, {
    reqheaders: { authorization: `Bearer ${authData.apiKey}` },
  })
    .get("/v1/parsers")
    .query({ status: "active" })
    .reply(200, { parsers: [{ id: parserId }] })
    .post("/v1/hooks", { targetUrl, event: "document.ready", parserId })
    .reply(201, {
      hookId: "hook_fixture",
      event: "document.ready",
      active: true,
      targetUrl,
      secret: "whsec_platform_fixture",
    })
    .get("/v1/documents")
    .query({ status: "ready", limit: 25, parserId })
    .reply(200, { documents: [document], nextCursor: null })
    .delete("/v1/hooks/hook_fixture")
    .reply(204);

  await appTester(app.authentication.test, { authData });

  const logs = [];
  const result = await handler({
    command: "execute",
    method: "triggers.new_verified_document.operation.performSubscribe",
    bundle: { authData, inputData: { parserId }, targetUrl },
    customLogger: (message, data) => logs.push({ message, data }),
  });
  assert.deepEqual(result.results, { hookId: "hook_fixture", active: true });
  assert.ok(logs.some(({ data }) => data.log_type === "http"));
  const logged = JSON.stringify(logs);
  assert.doesNotMatch(logged, /rp_live_platform_fixture|whsec_platform_fixture|callback-fixture/);

  assert.deepEqual(await appTester(trigger.performList, {
    authData,
    inputData: { parserId },
  }), [document]);
  assert.deepEqual(await appTester(trigger.perform, {
    authData,
    cleanedRequest: readyPayload,
  }), [readyPayload]);
  assert.deepEqual(await appTester(trigger.performUnsubscribe, {
    authData,
    subscribeData: result.results,
  }), {});
  api.done();
});

test("Zapier Core returns a document.needs_review event with its validation fields", async () => {
  assert.deepEqual(await appTester(needsReview.perform, {
    authData,
    cleanedRequest: reviewPayload,
  }), [reviewPayload]);
});

for (const [label, method, endpoint, query] of [
  ["Ready preview", "triggers.new_verified_document.operation.performList", "/v1/documents", { status: "ready", limit: 25 }],
  ["Needs Review preview", "triggers.document_needs_review.operation.performList", "/v1/documents", { status: "needs_review", limit: 25 }],
  ["document search", "searches.find_document.operation.perform", "/v1/documents", { limit: 10 }],
  ["exact document lookup", "searches.find_document.operation.perform", "/v1/documents/doc_queued_fixture", {}],
]) {
  test(`Zapier Core returns the ${label} results without logging their contents over HTTP`, async () => {
    const document = {
      ...documentDetails,
      status: query.status ?? documentDetails.status,
      extractedSummary: { invoice_number: "private-document-result-fixture" },
    };
    const exactLookup = endpoint.endsWith(`/${document.id}`);
    const response = exactLookup ? document : { documents: [document] };
    const api = nock(API_ORIGIN)
      .get(endpoint)
      .query(query)
      .reply(200, response);

    const httpLogs = [];
    const { results } = await handler({
      command: "execute",
      method,
      bundle: { authData, inputData: exactLookup ? { documentId: document.id } : {} },
      customLogger: (message, data) => {
        if (data.log_type === "http") {
          httpLogs.push({ message, data });
        }
      },
    });
    assert.deepEqual(results, [document]);
    assert.ok(httpLogs.length > 0);
    assert.doesNotMatch(JSON.stringify(httpLogs), /private-document-result-fixture|rp_live_platform_fixture/);
    api.done();
  });
}

test("Zapier Core explains the required permission when hook registration is forbidden", async () => {
  const targetUrl = "https://hooks.zapier.com/hooks/catch/123/callback-forbidden";
  const api = nock(API_ORIGIN)
    .post("/v1/hooks", { targetUrl, event: "document.ready", parserId: null })
    .reply(403, { error: "api key does not have the required scope", code: "FORBIDDEN" });

  await assert.rejects(appTester(trigger.performSubscribe, {
    authData,
    targetUrl,
    inputData: { parserId: null },
  }), (error) => {
    assert.match(error.message, /hooks:write/);
    assert.doesNotMatch(error.message, /callback-forbidden|rp_live_platform_fixture/);
    return true;
  });
  api.done();
});

test("webhook samples advertise only fields that the corresponding event delivers", () => {
  assert.deepEqual(Object.keys(trigger.sample).sort(), Object.keys(readyPayload).sort());
  assert.deepEqual(Object.keys(needsReview.sample).sort(), Object.keys(reviewPayload).sort());
  assert.deepEqual(trigger.sample.validation, readyPayload.validation);
  assert.equal(needsReview.sample.validation.mathStatus, "failed");
});

for (const [label, input, query, responseStatus] of [
  ["automatic", {}, {}, 202],
  ["asynchronous", { sync: false }, { sync: "false" }, 202],
  ["mapped asynchronous", { sync: "false" }, { sync: "false" }, 202],
  ["synchronous", { sync: true }, { sync: "true" }, 200],
  ["mapped synchronous", { sync: "true" }, { sync: "true" }, 200],
]) {
  test(`Zapier Core sends the correct query for ${label} extraction`, async () => {
    const body = { fileUrl: "https://files.example/invoice.pdf", filename: "invoice.pdf", externalId: "order_42" };
    const response = responseStatus === 202 ? queuedResult : documentDetails;
    const result = responseStatus === 202 ? queuedResult : { ...documentDetails, documentId: documentDetails.id };
    const api = nock(API_ORIGIN, {
      reqheaders: { authorization: `Bearer ${authData.apiKey}` },
    })
      .post("/v1/parsers/prs_fixture/extract", body)
      .query(query)
      .reply(responseStatus, response);

    assert.deepEqual(await appTester(extraction.perform, {
      authData,
      inputData: { parserId: "prs_fixture", ...body, ...input },
    }), result);
    api.done();
  });
}

test("Zapier Core treats blank optional extraction fields as unset", async () => {
  const fileUrl = "https://files.example/invoice.pdf";
  const api = nock(API_ORIGIN)
    .post("/v1/parsers/prs_fixture/extract", { fileUrl })
    .query({})
    .reply(202, queuedResult);

  assert.deepEqual(await appTester(extraction.perform, {
    authData,
    inputData: { parserId: "prs_fixture", fileUrl, filename: "", externalId: null, sync: "" },
  }), queuedResult);
  api.done();
});

test("Zapier Core reports a preflight failure without logging the source URL or document body", async () => {
  const fileUrl = "https://files.example/invoice.pdf?signature=signed-url-fixture";
  const failedDocument = {
    ...documentDetails,
    status: "failed_preflight",
    errorCode: "PASSWORD_PROTECTED",
    pageCount: 0,
    creditsCharged: 0,
    validation: { mathPassed: false, mathStatus: "insufficient_data", mathDiff: 0, minConfidence: 0, flags: [] },
    gcsRawPath: "private-document-path-fixture",
  };
  delete failedDocument.extractedSummary;
  const api = nock(API_ORIGIN)
    .post("/v1/parsers/prs_fixture/extract", { fileUrl })
    .query({ sync: "true" })
    .reply(422, failedDocument);

  const logs = [];
  await assert.rejects(handler({
    command: "execute",
    method: "creates.extract_document.operation.perform",
    bundle: { authData, inputData: { parserId: "prs_fixture", fileUrl, sync: true } },
    customLogger: (message, data) => logs.push({ message, data }),
  }), (error) => {
    assert.match(error.message, /password-protected/);
    assert.doesNotMatch(error.message, /signed-url-fixture|private-document-path-fixture|rp_live_platform_fixture/);
    return true;
  });
  assert.ok(logs.some(({ data }) => data.log_type === "http"));
  assert.doesNotMatch(JSON.stringify(logs), /signed-url-fixture|private-document-path-fixture|rp_live_platform_fixture/);
  api.done();
});

test("Zapier Core respects Retry-After during extraction", async () => {
  const fileUrl = "https://files.example/invoice.pdf";
  const api = nock(API_ORIGIN)
    .post("/v1/parsers/prs_fixture/extract", { fileUrl })
    .query({ sync: "false" })
    .reply(429, { error: "plan rate limit (60 req/min) exceeded", code: "RATE_LIMITED" }, { "Retry-After": "42" });

  await assert.rejects(appTester(extraction.perform, {
    authData,
    inputData: { parserId: "prs_fixture", fileUrl, sync: false },
  }), (error) => {
    assert.equal(error.name, "ThrottledError");
    assert.equal(JSON.parse(error.message).delay, 42);
    return true;
  });
  api.done();
});

test("Zapier Core explains a failed file download from the API error code", async () => {
  const fileUrl = "https://files.example/invoice.pdf";
  const api = nock(API_ORIGIN)
    .post("/v1/parsers/prs_fixture/extract", { fileUrl })
    .reply(400, { error: "fileUrl returned status 403", code: "DOWNLOAD_FAILED" });

  await assert.rejects(appTester(extraction.perform, {
    authData,
    inputData: { parserId: "prs_fixture", fileUrl },
  }), /could not download the file/);
  api.done();
});

test("Zapier Core finds the exact queued document at the official API origin", async () => {
  const processing = {
    ...documentDetails,
    status: "processing",
    pageCount: 0,
    creditsCharged: 0,
    validation: { mathPassed: false, mathStatus: "insufficient_data", mathDiff: 0, minConfidence: 0, flags: [] },
  };
  delete processing.extractedSummary;
  const api = nock(API_ORIGIN, {
    reqheaders: { authorization: `Bearer ${authData.apiKey}` },
  })
    .get("/v1/documents/doc_queued_fixture")
    .reply(200, processing);

  assert.deepEqual(await appTester(search.perform, {
    authData,
    inputData: { ...queuedResult, parserId: "prs_other", invoice_number: "OTHER" },
  }), [processing]);
  api.done();
});

test("Zapier Core returns no search results when an exact document ID is absent", async () => {
  const api = nock(API_ORIGIN)
    .get("/v1/documents/doc_missing")
    .reply(404, { error: "resource not found", code: "NOT_FOUND" });

  assert.deepEqual(await appTester(search.perform, {
    authData,
    inputData: { documentId: "doc_missing" },
  }), []);
  api.done();
});

test("Zapier Core searches the first page by the existing filters", async () => {
  const inputData = { invoice_number: "INV-42", parserId: "prs_fixture", status: "rejected_duplicate" };
  const duplicate = { ...documentDetails, status: "rejected_duplicate", duplicateOfDocId: "doc_original" };
  const api = nock(API_ORIGIN)
    .get("/v1/documents")
    .query({ ...inputData, limit: 10 })
    .reply(200, { documents: [duplicate], nextCursor: "next_cursor_fixture" });

  assert.deepEqual(await appTester(search.perform, {
    authData,
    inputData: { ...inputData, documentId: "" },
  }), [duplicate]);
  api.done();
});

test("Zapier Core surfaces a permission error during exact lookup", async () => {
  const api = nock(API_ORIGIN)
    .get("/v1/documents/doc_queued_fixture")
    .reply(403, { error: "api key does not have the required scope", code: "FORBIDDEN" });

  await assert.rejects(appTester(search.perform, {
    authData,
    inputData: { documentId: "doc_queued_fixture" },
  }), /403/);
  api.done();
});

test("Zapier Core rejects malformed document IDs before issuing a lookup", async () => {
  await assert.rejects(appTester(search.perform, {
    authData,
    inputData: { documentId: ".." },
  }), /valid FoliGrid document ID/);
});

test("Zapier Core rejects redirects before sending requests to another origin", async () => {
  const api = nock(API_ORIGIN, {
    reqheaders: { authorization: `Bearer ${authData.apiKey}` },
  })
    .get("/v1/parsers")
    .query({ status: "active" })
    .twice()
    .reply(302, "", { Location: "https://other.api.foligrid.com/v1/parsers" });
  const redirect = nock("https://other.api.foligrid.com")
    .get("/v1/parsers")
    .reply(200, { parsers: [] });

  await assert.rejects(appTester(app.authentication.test, { authData }), /redirect/i);
  await assert.rejects(handler({ command: "execute", method: extractionParserChoices, bundle: { authData } }), /redirect/i);
  api.done();
  assert.equal(redirect.isDone(), false);
});

test("Zapier Core rejects malformed parserId/hookId and ignores 404 on unsubscribe", async () => {
  const trigger = app.triggers.new_verified_document.operation;
  await assert.rejects(appTester(app.creates.extract_document.operation.perform, {
    authData,
    inputData: { parserId: "../documents", fileUrl: "https://example.com/inv.pdf" },
  }), /valid FoliGrid parser ID/);
  await assert.rejects(appTester(trigger.performSubscribe, {
    authData,
    targetUrl: "https://hooks.zapier.com/hooks/catch/1/abc",
    inputData: { parserId: "bad/id" },
  }), /valid FoliGrid parser ID/);
  await assert.rejects(appTester(trigger.performUnsubscribe, {
    authData,
    subscribeData: { hookId: ".." },
  }), /valid FoliGrid webhook subscription ID/);

  const api = nock(API_ORIGIN)
    .delete("/v1/hooks/hk_missing_hook")
    .reply(404, { error: "not found", code: "NOT_FOUND" })
    .delete("/v1/hooks/hk_server_error")
    .reply(500, { error: "internal error", code: "INTERNAL_ERROR" });

  assert.deepEqual(await appTester(trigger.performUnsubscribe, {
    authData,
    subscribeData: { hookId: "hk_missing_hook" },
  }), {});
  await assert.rejects(appTester(trigger.performUnsubscribe, {
    authData,
    subscribeData: { hookId: "hk_server_error" },
  }), /500/);
  api.done();
});
