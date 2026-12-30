const assert = require('node:assert/strict');
const { test } = require('node:test');

const { FoliGrid } = require('../dist/nodes/FoliGrid/FoliGrid.node');
const { FoliGridApi } = require('../dist/credentials/FoliGridApi.credentials');

const origin = 'https://api.foligrid.com';
const placeholderKey = 'synthetic-demo-key';
const fileUrl = 'https://files.example.invalid/demo.pdf?signature=s%2Binit';
const queued = { documentId: 'doc_demo', status: 'queued', pollUrl: 'https://external.invalid' };
const options = { sync: true, externalId: 'demo-ref', filename: 'demo.pdf' };
const extract = { operation: 'extract', parserId: 'prs_demo', fileUrl };
const workflowType = '@foligrid/n8n-nodes-foligrid.foliGrid';

function harness(parameters, httpRequest, { continueOnFail = false, tool = false, synthetic = false } = {}) {
	const node = new FoliGrid();
	return node.execute.call({
		getInputData: () => parameters.map(() => ({ json: {} })),
		getNodeParameter: (name, index, fallback, options) => {
			if (name === 'operation' && (tool || synthetic)) {
				assert.equal(options?.rawExpressions, true);
			}
			const item = parameters[index];
			return Object.hasOwn(item, name) ? item[name] : fallback;
		},
		getCredentials: async (name) => {
			assert.equal(name, 'foliGridApi');
			return { apiKey: placeholderKey };
		},
		getNode: () => ({ name: 'FoliGrid', type: synthetic ? `${workflowType}Tool` : workflowType }),
		isToolExecution: () => tool,
		continueOnFail: () => continueOnFail,
		helpers: { httpRequest },
	});
}

test('submits the unchanged file URL and optional fields to the official API', async () => {
	const ready = { id: 'doc_demo', status: 'ready', extractedSummary: { grand_total: 24 } };
	const [[item]] = await harness([{ ...extract, options }], async (request) => {
		assert.equal(request.url, `${origin}/v1/parsers/prs_demo/extract`);
		assert.equal(request.method, 'POST');
		assert.deepEqual(request.qs, { sync: true });
		assert.deepEqual(request.body, { fileUrl, externalId: 'demo-ref', filename: 'demo.pdf' });
		assert.equal(request.headers.Authorization, `Bearer ${placeholderKey}`);
		assert.equal(request.disableFollowRedirect, true);
		assert.equal(request.maxRedirects, 0);
		assert.equal(request.returnFullResponse, true);
		assert.equal(request.ignoreHttpStatusErrors, true);
		return { statusCode: 200, body: ready };
	});
	assert.deepEqual(item, { json: ready, pairedItem: { item: 0 } });
});

test('uses only the document ID to check an asynchronous extraction', async () => {
	const [[job]] = await harness([extract], async (request) => {
		assert.deepEqual(request.qs, { sync: false });
		assert.deepEqual(request.body, { fileUrl });
		return { statusCode: 202, body: queued };
	});
	assert.deepEqual(job.json, queued);

	const processing = { id: queued.documentId, status: 'processing' };
	const review = { id: queued.documentId, status: 'needs_review', validation: { flags: [] } };
	const responses = [processing, review];
	const [items] = await harness(
		responses.map(() => ({ operation: 'get', documentId: job.json.documentId })),
		async (request) => {
			assert.equal(request.method, 'GET');
			assert.equal(request.url, `${origin}/v1/documents/doc_demo`);
			assert.equal(request.body, undefined);
			assert.equal(request.disableFollowRedirect, true);
			return { statusCode: 200, body: responses.shift() };
		},
	);
	assert.deepEqual(items, [
		{ json: processing, pairedItem: { item: 0 } },
		{ json: review, pairedItem: { item: 1 } },
	]);
});

test('preserves a preflight validation document', async () => {
	const body = { id: 'doc_demo', status: 'failed_preflight', validation: { flags: ['example'] } };
	const [[item]] = await harness([extract], async () => ({ statusCode: 422, body }));
	assert.deepEqual(item.json, body);
});

test('runs Get Document from an AI tool with only the document ID', async () => {
	const body = { id: 'doc_demo', status: 'ready' };
	const get = async (request) => {
		assert.equal(request.method, 'GET');
		assert.equal(request.url, `${origin}/v1/documents/doc_demo`);
		assert.equal(request.body, undefined);
		return { statusCode: 200, body };
	};
	for (const context of [{ tool: true }, { synthetic: true }]) {
		const [items] = await harness(
			[{ documentId: body.id }, { operation: 'get', documentId: body.id }],
			get,
			context,
		);
		assert.deepEqual(items, [
			{ json: body, pairedItem: { item: 0 } },
			{ json: body, pairedItem: { item: 1 } },
		]);
	}
});

test('rejects injected operations in AI tools before making a request', async () => {
	const operations = ['extract', 'delete', '', false, 0, null, ['get'], { value: 'get' }, '={{ "get" }}'];
	let requests = 0;
	const httpRequest = async () => {
		requests++;
	};
	for (const context of [{ tool: true }, { synthetic: true }]) {
		const items = operations.map((operation) => ({ ...extract, documentId: 'doc_demo', operation }));
		const [output] = await harness(items, httpRequest, { ...context, continueOnFail: true });
		assert.deepEqual(
			output.map((item) => item.json.error),
			operations.map(() => 'FoliGrid Tool only supports Get Document.'),
		);
		await assert.rejects(harness([extract], httpRequest, context), {
			message: 'FoliGrid Tool only supports Get Document.',
		});
		await assert.rejects(harness([{ documentId: '../other' }], httpRequest, context), {
			message: 'Enter a valid document ID.',
		});
	}
	assert.equal(requests, 0);
});

test('rejects inputs that could modify the authenticated request path', async () => {
	const parameters = [
		{ ...extract, parserId: '../another' },
		{ ...extract, parserId: 'abc\n' },
		{ ...extract, fileUrl: 'http://files.example.invalid/demo.pdf' },
		{ ...extract, fileUrl: 'https://name:pass@files.example.invalid/demo.pdf' },
		{ operation: 'get', documentId: 'https://evil.example.invalid/v1/documents/demo' },
		{ operation: 'get', documentId: '%2e%2e' },
	];
	let called = false;
	const [items] = await harness(
		parameters,
		async () => {
			called = true;
		},
		{ continueOnFail: true },
	);
	assert.equal(called, false);
	assert.deepEqual(
		items.map((item) => item.pairedItem.item),
		[0, 1, 2, 3, 4, 5],
	);
	assert.ok(items.every((item) => typeof item.json.error === 'string'));
});

test('sanitizes transport errors and rejects redirect responses', async () => {
	for (const statusCode of [301, 302, 303, 307, 308]) {
		const output = await harness(
			[extract],
			async () => ({
				statusCode,
				headers: { location: `https://evil.example.invalid/${placeholderKey}` },
				body: { reflected: placeholderKey },
			}),
			{ continueOnFail: true },
		);
		assert.match(output[0][0].json.error, /unexpected redirect/);
		assert.doesNotMatch(JSON.stringify(output), /synthetic-demo-key|evil\.example/);
	}

	const rejected = harness([extract], async () => {
		throw new Error(`Transport error containing ${placeholderKey}`);
	});
	await assert.rejects(rejected, { message: 'Could not reach the FoliGrid API.' });

	const [[rateLimited]] = await harness(
		[extract],
		async () => ({ statusCode: 429, body: { reflected: placeholderKey } }),
		{ continueOnFail: true },
	);
	assert.equal(rateLimited.json.error, 'The FoliGrid API request failed (HTTP 429).');
});

test('credential checks send the API key only to the fixed parsers endpoint', async () => {
	const credential = new FoliGridApi();
	assert.equal(credential.properties[0].typeOptions.password, true);
	assert.equal(credential.restrictToSupportedNodes, true);
	const options = credential.test.request;
	assert.deepEqual(options, { method: 'GET', url: `${origin}/v1/parsers` });
	const request = await credential.authenticate({ apiKey: placeholderKey }, options);
	assert.equal(request.headers.Authorization, `Bearer ${placeholderKey}`);
	assert.equal(request.disableFollowRedirect, true);
	assert.equal(request.maxRedirects, 0);
	await assert.rejects(credential.authenticate({ apiKey: placeholderKey }, { ...options, method: 'POST' }));
	await assert.rejects(
		credential.authenticate({ apiKey: placeholderKey }, { ...options, url: 'https://external.example.invalid/v1/parsers' }),
	);
});
