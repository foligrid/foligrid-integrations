const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { Tournament } = require('@n8n/tournament');
const { Expression, Workflow } = require('n8n-workflow');

Expression.registerLegacyEvaluator(Tournament);

const templatePath = resolve(__dirname, '../templates/extract-sample-invoice.json');

test('the import warns about workspace-wide destinations before a live submission', () => {
	const template = JSON.parse(readFileSync(templatePath, 'utf8'));
	const instructions = template.nodes.find(node => node.name === 'Sample Quick Start').parameters.content;
	assert.match(instructions, /isolated workspace.*webhooks.*alerts.*auto-export/i);
});

const parserId = 'prs_demo';
const documentId = 'doc_demo';
const verified = {
	id: documentId,
	orgId: 'org_demo',
	parserId,
	source: 'api',
	status: 'ready',
	pageCount: 1,
	creditsCharged: 1,
	freeReparsesUsed24h: 0,
	createdAt: '2026-05-01T00:00:00Z',
	updatedAt: '2026-05-01T00:00:06Z',
	validation: { mathStatus: 'verified', mathPassed: true, flags: [], mathDiff: 0, minConfidence: 0.99 },
	extractedSummary: {
		vendor_name: 'Northstar Supply',
		invoice_number: 'INV-0418',
		invoice_date: '2026-04-18',
		currency: 'USD',
		grand_total: 277,
		line_items: [
			{ description: 'Shipping boxes', qty: 80, unit_price: 1.5, line_total: 120 },
			{ description: 'Stretch wrap rolls', qty: 6, unit_price: 15, line_total: 90 },
			{ description: 'Packing tape', qty: 10, unit_price: 4, line_total: 40 },
		],
	},
};

const accepted = { documentId, status: 'queued', pollUrl: 'https://elsewhere.example.invalid/poll' };
const processing = {
	...verified,
	status: 'processing',
	extractedSummary: undefined,
	creditsCharged: 0,
	validation: { mathStatus: 'insufficient_data', mathPassed: false, flags: [], mathDiff: 0, minConfidence: 0 },
};

function response(statusCode, body, headers = {}) {
	return { statusCode, body, headers };
}

// Execute the imported graph and its expressions with n8n-workflow. Only the
// built-in node effects are simulated, so this runner never opens a socket.
function runTemplate(responses, configuredParserId = parserId) {
	assert.ok(existsSync(templatePath), 'the importable sample invoice workflow is missing');
	const source = JSON.parse(readFileSync(templatePath, 'utf8'));
	const workflow = new Workflow({ ...source, nodeTypes: { getByNameAndVersion: () => undefined } });
	const nodes = Object.values(workflow.nodes);
	const trigger = nodes.filter(({ type }) => type === 'n8n-nodes-base.manualTrigger');
	assert.equal(trigger.length, 1, 'the template requires one manual trigger');
	assert.ok(nodes.every(({ type }) => type.startsWith('n8n-nodes-base.')));
	assert.ok(nodes.every(({ credentials }) => credentials === undefined), 'the export must not bind a credential');
	assert.equal(workflow.active, false);
	assert.ok(!source.pinData || Object.keys(source.pinData).length === 0, 'the export must not pin execution data');

	const runData = {};
	const execution = { resultData: { runData }, executionData: { contextData: {} } };
	const calls = [];
	const waits = [];
	let item = { json: {} };
	let node = trigger[0];
	for (let step = 0; step < 80; step++) {
		let branch = 0;
		const resolveParameter = (value) => workflow.expression.getParameterValue(
			value, execution, runData[node.name]?.length ?? 0, 0, node.name, [item], 'manual', {},
		);
		const params = node.parameters;
		switch (node.type) {
			case 'n8n-nodes-base.manualTrigger':
			case 'n8n-nodes-base.noOp':
				break;
			case 'n8n-nodes-base.set':
				item = { json: { ...JSON.parse(params.jsonOutput), parserId: configuredParserId } };
				break;
			case 'n8n-nodes-base.if': {
				assert.equal(params.conditions.conditions.length, 1);
				const [condition] = params.conditions.conditions;
				assert.deepEqual(condition.operator, { type: 'boolean', operation: 'true', singleValue: true });
				const outcome = resolveParameter(condition.leftValue);
				assert.equal(typeof outcome, 'boolean', node.name + ' must produce a boolean');
				branch = outcome ? 0 : 1;
				break;
			}
			case 'n8n-nodes-base.wait':
				assert.equal(params.resume, 'timeInterval');
				assert.equal(params.unit, 'seconds');
				waits.push(params.amount);
				break;
			case 'n8n-nodes-base.httpRequest': {
				assert.equal(params.authentication, 'genericCredentialType');
				assert.equal(params.genericAuthType, 'httpHeaderAuth');
				assert.equal(params.options.redirect.redirect.followRedirects, false);
				assert.ok(!params.sendHeaders, 'Authorization belongs in the credential');
				assert.equal(params.options.response.response.fullResponse, true);
				assert.equal(params.options.response.response.neverError, true);
				assert.ok(params.options.timeout > 0);
				assert.ok(!node.retryOnFail, 'an extraction request must never auto-retry');
				const url = new URL(resolveParameter(params.url));
				for (const query of params.queryParameters?.parameters ?? []) {
					url.searchParams.set(query.name, resolveParameter(query.value));
				}
				calls.push({
					method: params.method ?? 'GET',
					url: url.href,
					...(params.sendBody && { body: JSON.parse(resolveParameter(params.jsonBody)) }),
				});
				const next = responses[calls.length - 1];
				assert.ok(next, 'the data driven test needs a response for each allowed request');
				item = { json: next };
				break;
			}
			default:
				assert.fail('unexpected executable node ' + node.type);
		}
		(runData[node.name] ??= []).push({ data: { main: branch === 0 ? [[item]] : [[], [item]] } });
		const next = workflow.connectionsBySourceNode[node.name]?.main?.[branch] ?? [];
		if (!next.length) return { terminal: node.name, calls, waits, result: item.json };
		assert.equal(next.length, 1, 'sample extraction should follow one branch per run');
		node = workflow.getNode(next[0].node);
		assert.ok(node, 'connection must target a node in the template');
	}
	assert.fail('template did not terminate');
}

const extractRequest = {
	method: 'POST',
	url: 'https://api.foligrid.com/v1/parsers/prs_demo/extract?sync=false',
	body: { fileUrl: 'https://foligrid.com/samples/invoice-balanced.pdf', filename: 'invoice-balanced.pdf' },
};
const pollRequest = { method: 'GET', url: 'https://api.foligrid.com/v1/documents/doc_demo' };

test('an immediate verified invoice reaches the verified branch without polling', () => {
	const run = runTemplate([response(200, verified)]);
	assert.equal(run.terminal, 'Verified Invoice');
	assert.deepEqual(run.result.body.extractedSummary, verified.extractedSummary);
	assert.deepEqual(run.calls, [extractRequest]);
	assert.deepEqual(run.waits, []);
});

test('a queued invoice is queried by id and may verify on the final poll', () => {
	const run = runTemplate([
		response(202, accepted),
		...Array(5).fill(response(200, processing)),
		response(200, verified),
	]);
	assert.equal(run.terminal, 'Verified Invoice');
	assert.deepEqual(run.calls, [extractRequest, ...Array(6).fill(pollRequest)]);
	assert.deepEqual(run.waits, [5, 5, 5, 5, 5, 5]);
});

test('an invoice still pending after six polls stops with its document id', () => {
	const run = runTemplate([response(202, accepted), ...Array(6).fill(response(200, processing))]);
	assert.equal(run.terminal, 'Polling Limit Reached');
	assert.equal(run.result.body.id, documentId);
	assert.deepEqual(run.calls, [extractRequest, ...Array(6).fill(pollRequest)]);
	assert.deepEqual(run.waits, [5, 5, 5, 5, 5, 5]);
});

const reviewCases = [
	['math discrepancy', { status: 'needs_review', validation: { ...verified.validation, mathPassed: false, mathStatus: 'failed', flags: ['MATH_MISMATCH'] } }],
	['duplicate candidate', { validation: { ...verified.validation, flags: ['DUPLICATE_CANDIDATE'] } }],
	['dismissed duplicate', { status: 'rejected_duplicate' }],
	['linked duplicate', { duplicateOfDocId: 'doc_previous' }],
	['insufficient math data', { validation: { ...verified.validation, mathPassed: false, mathStatus: 'insufficient_data' } }],
	['disabled math validation', { validation: { ...verified.validation, mathPassed: false, mathStatus: 'not_applicable' } }],
	['missing math outcome on a legacy document', { validation: { ...verified.validation, mathStatus: undefined } }],
	['missing extraction summary', { extractedSummary: undefined }],
	['deletion pending', { deletionPending: true }],
];

for (const [name, differences] of reviewCases) {
	test(name + ' routes the invoice to manual review', () => {
		const document = { ...verified, ...differences };
		const run = runTemplate([response(202, accepted), response(200, document)]);
		assert.equal(run.terminal, 'Needs Manual Review');
		assert.deepEqual(run.result.body, document);
		assert.deepEqual(run.calls, [extractRequest, pollRequest]);
	});
}

test('preflight validation failure remains visible in manual review', () => {
	const run = runTemplate([response(422, { ...processing, status: 'failed_preflight', errorCode: 'PASSWORD_PROTECTED' })]);
	assert.equal(run.terminal, 'Needs Manual Review');
	assert.equal(run.result.body.errorCode, 'PASSWORD_PROTECTED');
	assert.deepEqual(run.calls, [extractRequest]);
});

test('API errors stop without polling or labeling the payload verified', () => {
	const failures = [
		[response(307, verified, { location: 'https://elsewhere.example.invalid' })],
		[response(403, { code: 'FORBIDDEN' })],
		[response(422, { code: 'UNSUPPORTED_ATTACHMENT' })],
		[response(200, { ...verified, status: 'failed' })],
		[response(202, { ...accepted, documentId: '../parsers' })],
		[response(202, accepted), response(200, { ...verified, id: 'doc_other' })],
	];
	for (const replies of failures) {
		const run = runTemplate(replies);
		assert.equal(run.terminal, 'Extraction or API Error');
		assert.deepEqual(run.calls, replies.length === 1 ? [extractRequest] : [extractRequest, pollRequest]);
	}
});

test('unconfigured or unsafe parser IDs cannot initiate an authenticated request', () => {
	for (const invalid of ['', '../documents', 'prs_demo\n', 'https://elsewhere.example.invalid']) {
		const run = runTemplate([], invalid);
		assert.equal(run.terminal, 'Configure the Invoice Parser ID');
		assert.deepEqual(run.calls, []);
	}
});
