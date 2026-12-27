import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { extractInvoice } from "./invoice-extraction.mjs";

const script = fileURLToPath(new URL("./invoice-extraction.mjs", import.meta.url));
const networkGuard = `data:text/javascript,${encodeURIComponent(
  "globalThis.fetch = () => { throw new Error('Unexpected network request'); };",
)}`;
const run = { parserId: "prs_test", sample: "balanced", pollIntervalMs: 0 };

test("the offline CLI output matches both fictional invoices with fetch disabled", () => {
  const expected = readFileSync(new URL("./expected-results.json", import.meta.url), "utf8");
  const output = execFileSync(process.execPath, ["--import", networkGuard, script], { encoding: "utf8" });
  assert.equal(output, expected);
  const [balanced, discrepancy] = JSON.parse(output);
  assert.equal(balanced.invoice.printedTotal, 250 + 20 + 12 - 5);
  assert.equal(balanced.route, "ready_for_delivery");
  assert.equal(discrepancy.invoice.printedTotal - balanced.invoice.printedTotal, discrepancy.mathDiff);
  assert.equal(discrepancy.route, "manual_review");
});

test("live mode requires an explicit sample and an API key", () => {
  for (const [args, message] of [
    [["--live"], /Usage:/],
    [["--live", "balanced"], /Set FOLIGRID_API_KEY/],
  ]) {
    const result = spawnSync(process.execPath, ["--import", networkGuard, script, ...args], {
      encoding: "utf8",
      env: {},
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
    assert.equal(result.stdout, "");
  }
});

test("polls only the documented API origin even if the response supplies another URL", async () => {
  const methods = [];
  const result = await extractInvoice({
    ...run,
    apiKey: "offline-test-key",
    fetchImpl: async (url, options) => {
      methods.push(options.method);
      assert.equal(url.origin, "https://api.foligrid.com");
      assert.equal(options.headers.Authorization, "Bearer offline-test-key");
      assert.equal(options.redirect, "error");
      assert.ok(options.signal instanceof AbortSignal);
      if (options.method === "POST") {
        assert.equal(url.pathname + url.search, "/v1/parsers/prs_test/extract?sync=false");
        assert.deepEqual(JSON.parse(options.body), {
          fileUrl: "https://foligrid.com/samples/invoice-balanced.pdf",
          filename: "invoice-balanced.pdf",
        });
        return Response.json({
          documentId: "doc_test",
          status: "queued",
          pollUrl: "https://elsewhere.invalid/doc_test",
        }, { status: 202 });
      }

      assert.equal(url.pathname, "/v1/documents/doc_test");
      return Response.json({
        id: "doc_test",
        status: methods.length === 2 ? "processing" : "ready",
        validation: { mathStatus: "verified", flags: [] },
      });
    },
  });
  assert.equal(result.route, "ready_for_delivery");
  assert.deepEqual(methods, ["POST", "GET", "GET"]);
});

test("routes immediate results and never advances unchecked or flagged invoices", async () => {
  for (const [httpStatus, status, validation, route] of [
    [200, "ready", { mathStatus: "verified", flags: [] }, "ready_for_delivery"],
    [200, "ready", { mathPassed: true, flags: [] }, "manual_review"],
    [200, "ready", { mathStatus: "verified", flags: ["LOW_CONFIDENCE"] }, "manual_review"],
    [200, "needs_review", { mathStatus: "verified", flags: [] }, "manual_review"],
    [200, "rejected_duplicate", {}, "stop"],
    [200, "failed", {}, "stop"],
    [422, "failed_preflight", {}, "stop"],
  ]) {
    const result = await extractInvoice({
      ...run,
      fetchImpl: async (_url, { method }) => {
        assert.equal(method, "POST");
        return Response.json({ id: "doc_test", status, validation }, { status: httpStatus });
      },
    });
    assert.equal(result.route, route);
  }
});

test("stops after a bounded number of reads and reports the existing document ID", async () => {
  let reads = 0;
  await assert.rejects(extractInvoice({
    ...run,
    fetchImpl: async (_url, { method }) => {
      if (method === "POST") {
        return Response.json({ documentId: "doc_test", status: "queued" }, { status: 202 });
      }
      reads++;
      return Response.json({ id: "doc_test", status: "processing" });
    },
  }), /Reached the poll limit\. Check document doc_test/);
  assert.equal(reads, 30);
});

test("rejects invalid document IDs and mismatched poll responses", async () => {
  await assert.rejects(extractInvoice({
    ...run,
    fetchImpl: async (_url, { method }) => {
      assert.equal(method, "POST");
      return Response.json({ documentId: "../unexpected", status: "queued" }, { status: 202 });
    },
  }), /Expected a document ID/);

  await assert.rejects(extractInvoice({
    ...run,
    fetchImpl: async (_url, { method }) => method === "POST"
      ? Response.json({ documentId: "doc_test", status: "queued" }, { status: 202 })
      : Response.json({ id: "other_doc", status: "ready" }),
  }), /The response did not match the queued document/);
});

test("reports HTTP failures without exposing the response body or resubmitting", async () => {
  let calls = 0;
  await assert.rejects(extractInvoice({
    ...run,
    fetchImpl: async () => {
      calls++;
      return Response.json({ error: "Untrusted response" }, { status: 429 });
    },
  }), { message: "Submit extraction returned HTTP 429." });
  assert.equal(calls, 1);
});
