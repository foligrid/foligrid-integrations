import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createDemoFetch, samples } from "./sample-invoices.mjs";

const read = (file) => readFileSync(new URL(`./automation/${file}`, import.meta.url), "utf8");
const collection = () => JSON.parse(read("FoliGrid.postman_collection.json"));
const api = "https://api.foligrid.com";

test("the import contains three fixed API requests with no stored key or scripts", () => {
  const kit = collection();
  assert.deepEqual(kit.auth, { type: "bearer", bearer: [{ key: "token", type: "string", value: "{{foligridApiKey}}" }] });
  assert.deepEqual(Object.fromEntries(kit.variable.map(({ key, value }) => [key, value])), {
    parserId: "prs_demo", documentId: "doc_demo_balanced", sample: "balanced",
  });
  assert.doesNotMatch(JSON.stringify(kit), /"(event|script|Authorization|cookie)"\s*:|rp_live_/i);
  assert.deepEqual(kit.item.map(({ request }) => [request.method, request.url]), [
    ["GET", `${api}/v1/parsers?status=active`],
    ["POST", `${api}/v1/parsers/{{parserId}}/extract?sync=false`],
    ["GET", `${api}/v1/documents/{{documentId}}`],
  ]);
  for (const { request, response, protocolProfileBehavior } of kit.item) {
    assert.equal(protocolProfileBehavior.disableCookies, true);
    assert.equal(protocolProfileBehavior.followRedirects, false);
    assert.equal(request.auth, undefined);
    const headers = [{ key: "Accept", value: "application/json" }];
    if (request.method === "POST") headers.push({ key: "Content-Type", value: "application/json" });
    assert.deepEqual(request.header, headers);
    for (const [index, example] of response.entries()) {
      const sample = index === 0 ? "balanced" : "discrepancy";
      const original = JSON.stringify(request).replaceAll("{{parserId}}", "prs_demo")
        .replaceAll("{{documentId}}", `doc_demo_${sample}`).replaceAll("{{sample}}", sample);
      assert.deepEqual(example.originalRequest, JSON.parse(original));
      assert.equal(example.code, request.method === "POST" ? 202 : 200);
    }
  }
});

test("both saved examples and webhook samples agree with the offline invoice workflow", async () => {
  const [list, post, get] = collection().item;
  const parser = JSON.parse(list.response[0].body).parsers[0];
  assert.equal(parser.status, "active");
  assert.equal(parser.autoExportVerified, true);
  assert.equal(parser.mathValidation.enabled, true);
  const demo = createDemoFetch();
  for (const [sample, filename] of samples) {
    const index = sample === "balanced" ? 0 : 1;
    const body = post.request.body.raw.replaceAll("{{sample}}", sample);
    assert.deepEqual(JSON.parse(body), { filename, fileUrl: `https://foligrid.com/samples/${filename}` });
    const submit = await demo(new URL(post.request.url.replace("{{parserId}}", parser.id)), { method: "POST", body });
    assert.equal(submit.status, 202);
    const job = await submit.json();
    assert.deepEqual(JSON.parse(post.response[index].body), job);
    const url = new URL(get.request.url.replace("{{documentId}}", job.documentId));
    assert.equal((await (await demo(url, { method: "GET" })).json()).status, "processing");
    const doc = await (await demo(url, { method: "GET" })).json();
    assert.deepEqual(JSON.parse(get.response[index].body), doc);
    const event = `document.${doc.status}`;
    const hook = JSON.parse(read(`${event}.json`));
    const fields = ["id", "orgId", "parserId", "status", "validation", "extractedSummary", "createdAt", "updatedAt"];
    assert.ok(hook.deliveryId);
    assert.deepEqual(hook, { event, deliveryId: hook.deliveryId, ...Object.fromEntries(fields.map((k) => [k, doc[k]])) });
  }
  assert.notEqual(JSON.parse(read("document.ready.json")).deliveryId, JSON.parse(read("document.needs_review.json")).deliveryId);
});

test("Pabbly action snippets match Postman requests without copying credentials", () => {
  const { item, variable } = collection();
  const resolve = (input) => variable.reduce((s, { key, value }) => s.replaceAll(`{{${key}}}`, value), input);
  const snippets = Array.from(read("README.md").matchAll(/```sh\n([^`]+?)\n```/g), (match) => match[1]);
  const expected = item.map(({ request }) => {
    const lines = [`curl --request ${request.method} '${resolve(request.url)}'`];
    for (const { key, value } of request.header) lines.push(`  --header '${key}: ${value}'`);
    if (request.body) lines.push(`  --data-raw '${JSON.stringify(JSON.parse(resolve(request.body.raw)))}'`);
    return lines.join(" \\\n");
  });
  assert.deepEqual(snippets, expected);
});
