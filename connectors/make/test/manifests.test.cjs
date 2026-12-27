const assert = require('node:assert/strict');
const { test } = require('node:test');

const app = require('../app.json');
const search = require('../modules/find_document.json');
const universal = require('../modules/make_api_call.json');

test('document search follows the API cursor and caps total results', () => {
  assert.deepEqual(search.communication.pagination, {
    qs: { cursor: '{{body.nextCursor}}' },
    condition: '{{body.nextCursor}}',
  });
  assert.equal(search.communication.response.limit, '{{ifempty(parameters.limit, 25)}}');
  assert.equal(search.communication.response.iterate, '{{body.documents}}');
});

test('the universal module uses a fixed API prefix and does not follow redirects', () => {
  assert.ok(app.modules.includes(universal.name));
  assert.equal(universal.type, 'universal');
  assert.equal(universal.communication.followRedirect, false);
  assert.equal(universal.communication.followAllRedirect, false);
  assert.equal(universal.communication.headers, undefined);
  const pathPattern = new RegExp(universal.parameters.find(field => field.name === 'path').validate.pattern);
  const relativeUrl = universal.communication.url.replace('{{parameters.path}}', 'documents/doc_demo');
  assert.equal(new URL(relativeUrl, app.base.baseUrl).href, 'https://api.foligrid.com/v1/documents/doc_demo');
  assert.ok(pathPattern.test('parsers/prs_demo/extract'));
  for (const invalid of ['..', '../docs', 'parsers?status=active', '//external.example.invalid', 'https://external.example.invalid']) {
    assert.ok(!pathPattern.test(invalid));
  }
  for (const hidden of ['request.headers.authorization', 'request.body', 'response.body']) {
    assert.ok(universal.communication.log.sanitize.includes(hidden));
  }
});
