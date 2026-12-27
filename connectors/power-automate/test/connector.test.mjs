import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const connectorFile = new URL('../apiDefinition.swagger.json', import.meta.url);

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function readConnector() {
  assert.ok(existsSync(connectorFile), 'The connector must ship an importable Swagger definition');
  return readJson(connectorFile);
}

function schemaFor(connector, schema) {
  if (!schema.$ref) return schema;
  const name = schema.$ref.match(/^#\/definitions\/([^/]+)$/)?.[1];
  assert.ok(name && connector.definitions[name], 'Schemas must resolve inside the connector file');
  return connector.definitions[name];
}

test('the connector has three actions on the authenticated HTTPS production API', () => {
  const connector = readConnector();
  assert.equal(connector.swagger, '2.0');
  assert.equal(connector.host, 'api.foligrid.com');
  assert.equal(connector.basePath, '/v1');
  assert.deepEqual(connector.schemes, ['https']);
  assert.deepEqual(connector.security, [{ BearerApiKey: [] }]);
  assert.deepEqual(connector.securityDefinitions, {
    BearerApiKey: {
      type: 'apiKey',
      name: 'Authorization',
      in: 'header',
      description: 'Enter Bearer followed by a space and your FoliGrid API key.',
    },
  });

  const operations = Object.entries(connector.paths).flatMap(([path, item]) =>
    Object.entries(item).map(([method, operation]) => {
      assert.ok(operation.summary && operation.description && operation['x-ms-visibility'] === 'important');
      assert.equal(operation.security, undefined, 'Actions inherit the global credential');
      assert.equal(operation.schemes, undefined, 'Actions inherit the global HTTPS transport');
      assert.equal(operation['x-ms-trigger'], undefined);
      return [method, path, operation.operationId];
    }),
  );
  assert.deepEqual(operations, [
    ['get', '/parsers', 'ListActiveParsers'],
    ['post', '/parsers/{id}/extract', 'ExtractDocument'],
    ['get', '/documents/{id}', 'GetDocument'],
  ]);
});

test('the extraction parser selector maps active parser names to IDs', () => {
  const connector = readConnector();
  const list = connector.paths['/parsers'].get;
  assert.ok(!list.parameters?.length, 'The FoliGrid API lists active parsers by default');
  const extract = connector.paths['/parsers/{id}/extract'].post;
  const parserId = extract.parameters.find(({ in: location }) => location === 'path');
  assert.equal(parserId.name, 'id');
  assert.equal(parserId.required, true);

  const dropdown = parserId['x-ms-dynamic-values'];
  assert.equal(dropdown.operationId, list.operationId);
  assert.deepEqual(dropdown.parameters, {});
  const output = schemaFor(connector, list.responses['200'].schema);
  const collection = output.properties[dropdown['value-collection']];
  assert.equal(collection.type, 'array');
  const parser = schemaFor(connector, collection.items);
  assert.equal(parser.properties[dropdown['value-path']].type, 'string');
  assert.equal(parser.properties[dropdown['value-title']].type, 'string');
  assert.equal(dropdown['value-path'], 'id');
  assert.equal(dropdown['value-title'], 'name');
  assert.deepEqual(parser.properties.status.enum, ['active']);
});

test('the extraction POST sends only a public HTTPS URL and optional source metadata', () => {
  const connector = readConnector();
  const extract = connector.paths['/parsers/{id}/extract'].post;
  assert.deepEqual(extract.consumes, ['application/json']);
  assert.deepEqual(extract.parameters.map(({ in: location }) => location), ['path', 'body']);
  const body = extract.parameters.find(({ in: location }) => location === 'body');
  assert.equal(body.required, true);

  const schema = schemaFor(connector, body.schema);
  assert.deepEqual(schema.required, ['fileUrl']);
  assert.deepEqual(Object.keys(schema.properties), ['fileUrl', 'filename', 'externalId']);
  const url = new RegExp(schema.properties.fileUrl.pattern);
  assert.equal(url.test('https://foligrid.com/samples/invoice-balanced.pdf'), true);
  for (const candidate of ['http://example.org/file.pdf', '//example.org/file.pdf', 'https://', 'https://user:pass@example.org/file.pdf', 'https://example.org/file.pdf#section', String.raw`https://example.org\invoices`]) {
    assert.equal(url.test(candidate), false, candidate);
  }
  assert.equal(schema.properties.externalId.maxLength, 512);
});

test('the designer can expose either successful extraction ID while the flow handles 422 separately', () => {
  const connector = readConnector();
  const extract = connector.paths['/parsers/{id}/extract'].post;
  const responses = extract.responses;
  const success = schemaFor(connector, responses['200'].schema);
  assert.equal(success.properties.id.type, 'string');
  assert.equal(success.properties.documentId.type, 'string');
  assert.equal(success.properties.status.type, 'string');
  assert.ok(!success.required?.includes('id') && !success.required?.includes('documentId'));
  assert.ok(responses['202'], 'A queued response must be documented');
  assert.ok(responses['422'], 'A rejected upload must be documented');
  assert.ok(responses['503'], 'Unconfirmed queue outcomes must be documented');
  assert.ok(!Object.hasOwn(success.properties, 'pollUrl'), 'Use Get Document with the ID');
  assert.deepEqual(
    Object.entries(responses).filter(([, response]) => response.schema).map(([code]) => code),
    ['200'],
    'Microsoft only uses one response schema in the designer',
  );
});

test('document lookup exposes states and the canonical validation outcome used for routing', () => {
  const connector = readConnector();
  const getDocument = connector.paths['/documents/{id}'].get;
  const [documentId] = getDocument.parameters;
  assert.equal(documentId.name, 'id');
  assert.equal(documentId.in, 'path');
  assert.equal(documentId.required, true);
  const id = new RegExp(documentId.pattern);
  assert.equal(id.test('doc_demo_balanced'), true);
  for (const candidate of ['../parsers', 'https://example.org', 'doc%2Fa', 'doc with space']) {
    assert.equal(id.test(candidate), false, candidate);
  }

  const output = schemaFor(connector, getDocument.responses['200'].schema);
  assert.deepEqual(output.properties.status.enum, [
    'queued', 'processing', 'ready', 'needs_review', 'rejected_duplicate', 'failed_preflight', 'failed',
  ]);
  const validation = schemaFor(connector, output.properties.validation);
  assert.deepEqual(validation.properties.mathStatus.enum, ['verified', 'failed', 'insufficient_data', 'not_applicable']);
  assert.equal(validation.properties.flags.type, 'array');
  assert.equal(validation.properties.flags.items.type, 'string');
  assert.equal(validation.properties.flags.items.enum, undefined, 'Future flags must remain visible');
});

test('the designer exposes the fields needed for an invoice discrepancy report', () => {
  const connector = readConnector();
  const lookup = connector.paths['/documents/{id}'].get;
  const output = schemaFor(connector, lookup.responses['200'].schema);
  const validation = schemaFor(connector, output.properties.validation);
  const summary = schemaFor(connector, output.properties.extractedSummary);
  assert.equal(validation.properties.mathDiff.type, 'number');
  assert.equal(summary.properties.invoice_number.type, 'string');
  assert.equal(summary.properties.po_number.type, 'string');
  assert.equal(summary.properties.grand_total.type, 'number');
  assert.equal(summary.properties.currency.type, 'string');
  assert.equal(summary.properties.line_items.type, 'array');
  const row = schemaFor(connector, summary.properties.line_items.items);
  for (const key of ['qty', 'unit_price', 'line_total']) assert.equal(row.properties[key].type, 'number');
});
