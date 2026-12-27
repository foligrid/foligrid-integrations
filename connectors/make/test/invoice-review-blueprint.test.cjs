const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const load = () => JSON.parse(readFileSync(join(__dirname, '../templates/invoice-review.blueprint.json'), 'utf8'));
const example = (file) => join(__dirname, '../../../examples', file);

test('the offline Make example has two local steps and no connections or outbound actions', () => {
  const blueprint = load();
  assert.deepEqual(blueprint.flow.map(({ id, module, version }) => [id, module, version]), [
    [1, 'json:ParseJSON', 1], [2, 'util:ComposeTransformer', 1],
  ]);
  assert.deepEqual(blueprint.flow[0].parameters, { type: '' });
  assert.deepEqual(blueprint.flow[1].parameters, {});
  assert.doesNotMatch(JSON.stringify(blueprint), /__IMTCONN__|rp_live_|authorization|https?:|webhook|schedule|onerror|"routes"/i);
});

test('the two input documents match the demo API results including discrepancy and flags', async () => {
  const { createDemoFetch, samples } = await import(example('sample-invoices.mjs'));
  const fetchExample = createDemoFetch();
  const expected = [];
  for (const filename of samples.values()) {
    const body = JSON.stringify({ fileUrl: 'https://foligrid.com/samples/' + filename, filename });
    const submission = await fetchExample(new URL('https://api.foligrid.com/v1/parsers/prs_demo/extract?sync=false'), { method: 'POST', body });
    const { pollUrl } = await submission.json();
    await fetchExample(new URL(pollUrl), { method: 'GET' });
    const { id, status, validation, extractedSummary } = await (await fetchExample(new URL(pollUrl), { method: 'GET' })).json();
    const { invoice_number, currency, grand_total } = extractedSummary;
    expected.push({ id, status, validation, extractedSummary: { invoice_number, currency, grand_total } });
  }
  assert.deepEqual(JSON.parse(load().flow[0].mapper.json), expected);
});

test('only documents needing review reach the summary, which shows the printed total and difference separately', () => {
  const [source, report] = load().flow;
  assert.deepEqual(report.filter.conditions, [[{ a: '{{1.status}}', o: 'text:equal', b: 'needs_review' }]]);
  const docs = JSON.parse(source.mapper.json);
  const [review] = docs.filter(doc => doc.status === report.filter.conditions[0][0].b);
  assert.equal(review.id, 'doc_demo_discrepancy');
  assert.equal(docs[0].status, 'ready');
  const rendered = report.mapper.value.replace(/\{\{1\.([a-zA-Z0-9_.]+)\}\}/g, (_, path) => {
    const value = path.split('.').reduce((obj, prop) => obj[prop], review);
    assert.ok(['string', 'number'].includes(typeof value), path);
    return value;
  });
  assert.doesNotMatch(rendered, /\{\{|\}\}/);
  assert.match(rendered, /INV-0419/);
  assert.match(rendered, /Printed total: USD 289/);
  assert.match(rendered, /Difference: USD 12/);
  assert.match(rendered, /Math check: failed/);
  assert.match(rendered, /doc_demo_discrepancy/);
});
