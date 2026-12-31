const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const templateDirectory = path.join(__dirname, '..', 'templates');
const foligridType = '@foligrid/n8n-nodes-foligrid.foliGrid';
const sheetsWorkflow = require('../templates/invoice-line-items-to-google-sheets.json');
const csvWorkflow = require('../templates/existing-invoice-to-csv.json');
const documentId = 'doc_synthetic';
const externalId = 'fixture_2026_001';

function node(workflow, name) {
	return workflow.nodes.find((entry) => entry.name === name);
}

function runCode(workflow, name, input, { runIndex = 0, prior = {} } = {}) {
	const code = node(workflow, name).parameters.jsCode;
	const result = vm.runInNewContext(`(() => {\n${code}\n})()`, {
		$input: { first: () => ({ json: input }) },
		$runIndex: runIndex,
		$(parent) {
			assert.ok(Object.hasOwn(prior, parent), `Missing fixture output for ${parent}`);
			return { first: () => ({ json: prior[parent] }) };
		},
	});
	return JSON.parse(JSON.stringify(result)).map((item) => item.json);
}

function inspect(workflow, document, runIndex = 0, useExisting = false) {
	const prior = {
		'Check Invoice Settings': { useExisting, documentId, externalId },
		'Check Document ID': { documentId },
	};
	if (!useExisting) prior['Capture Submission'] = { documentId };
	return runCode(workflow, 'Inspect Invoice', document, { runIndex, prior })[0];
}

const invoice = {
	id: documentId,
	status: 'ready',
	validation: { mathStatus: 'verified', mathPassed: true, flags: [] },
	extractedSummary: {
		vendor_name: 'Synthetic Supplier',
		invoice_number: '000123',
		invoice_date: '2026-09-01',
		currency: 'USD',
		grand_total: 11.25,
		tax_amount: 0,
		tax_treatment: 'none',
		line_items: [
			{ description: 'Sample part', sku: '01', qty: '2.000', unit_price: '5.625', line_total: 11.25 },
			{ description: 'Included service', qty: 1, unit_price: 0, line_total: 0, tax_rate: 0, tax_amount: 0 },
		],
	},
};

for (const workflow of [sheetsWorkflow, csvWorkflow]) {
	test(`${workflow.name} imports as an inactive manual workflow without account data`, () => {
		assert.equal(workflow.active, false);
		assert.deepEqual(workflow.pinData, {});
		assert.equal(workflow.settings.saveManualExecutions, false);
		assert.equal(workflow.nodes.filter((entry) => entry.type === 'n8n-nodes-base.manualTrigger').length, 1);
		assert.ok(workflow.nodes.every((entry) => !entry.credentials && !entry.retryOnFail));
		const names = workflow.nodes.map((entry) => entry.name);
		assert.equal(new Set(names).size, names.length);
		for (const [name, connection] of Object.entries(workflow.connections)) {
			assert.ok(names.includes(name));
			assert.ok(connection.main.flat().every((edge) => names.includes(edge.node)));
		}
		const settings = workflow.nodes.find((entry) => entry.type === 'n8n-nodes-base.set');
		assert.ok(settings.parameters.assignments.assignments.every((field) => field.value === ''));
		const fg = workflow.nodes.filter((entry) => entry.type === foligridType);
		assert.ok(fg.every((entry) => entry.typeVersion === 1));
		assert.deepEqual(fg.map((entry) => entry.parameters.operation),
			workflow === sheetsWorkflow ? ['extract', 'get'] : ['get']);
	});

	test(`${workflow.name} preserves ordered rows, precision and explicit zero tax`, () => {
		const result = inspect(workflow, invoice);
		assert.equal(result.outcome, 'verified');
		assert.deepEqual(result.rows.map((row) => row.row_key), [documentId + ':1', documentId + ':2']);
		assert.equal(result.rows[0].invoice_number, '000123');
		assert.equal(result.rows[0].unit_price, '5.625');
		assert.equal(result.rows[0].line_tax_rate, '');
		assert.equal(result.rows[1].line_tax_rate, 0);
		assert.equal(result.rows[1].line_tax_amount, 0);
		assert.equal(result.rows[1].invoice_tax_amount, 0);
		assert.ok(result.rows.every((row) => row.invoice_line_count === 2));
	});

	test(`${workflow.name} routes uncertain, flagged and incomplete invoices to review`, () => {
		const failures = [
			{ error: 'API unavailable' },
			{ ...invoice, id: 'doc_other' },
			{ ...invoice, status: 'failed_preflight' },
			{ ...invoice, status: 'needs_review' },
			{ ...invoice, duplicateOfDocId: 'doc_duplicate' },
			{ ...invoice, deletionPending: true },
			{ ...invoice, validation: { ...invoice.validation, mathPassed: false } },
			{ ...invoice, validation: { mathStatus: 'failed', flags: [] } },
			{ ...invoice, validation: { ...invoice.validation, flags: ['low_confidence'] } },
			{ ...invoice, validation: { ...invoice.validation, flags: null } },
			{ ...invoice, extractedSummary: { ...invoice.extractedSummary, currency: '$' } },
			{ ...invoice, extractedSummary: { ...invoice.extractedSummary, line_items_count: 3 } },
			{ ...invoice, extractedSummary: { ...invoice.extractedSummary, line_items: [] } },
			{ ...invoice, extractedSummary: { ...invoice.extractedSummary, line_items: Array(201).fill(invoice.extractedSummary.line_items[0]) } },
			{ ...invoice, extractedSummary: {
				...invoice.extractedSummary,
				line_items: [invoice.extractedSummary.line_items[0], { description: 'Missing total', qty: 1, unit_price: 1 }],
			} },
		];
		for (const failure of failures) {
			const result = inspect(workflow, failure);
			assert.equal(result.outcome, 'review');
			assert.equal(result.documentId, documentId);
			assert.ok(result.reason.length > 0);
			assert.equal(result.rows, undefined);
		}
	});
}

test('the Google Sheets workflow can resume without visiting the submission node', () => {
	const [ready] = runCode(sheetsWorkflow, 'Check Invoice Settings', { documentId: ' ' + documentId + ' ' });
	assert.equal(ready.outcome, 'continue');
	assert.equal(ready.useExisting, true);
	assert.equal(ready.documentId, documentId);
	assert.equal(inspect(sheetsWorkflow, invoice, 0, true).outcome, 'verified');
	assert.equal(sheetsWorkflow.connections['Use an Existing Invoice?'].main[0][0].node, 'Get Invoice');
	assert.equal(node(sheetsWorkflow, 'Submit Invoice Once').retryOnFail, false);
	assert.deepEqual(Object.values(sheetsWorkflow.connections).flatMap((target) => target.main.flat())
		.filter((edge) => edge.node === 'Submit Invoice Once'), [{ node: 'Submit Invoice Once', type: 'main', index: 0 }]);
	const [missing] = runCode(sheetsWorkflow, 'Check Invoice Settings', {});
	assert.equal(missing.outcome, 'review');
	const [newInvoice] = runCode(sheetsWorkflow, 'Check Invoice Settings', {
		parserId: 'prs_synthetic', fileUrl: 'https://example.test/invoice.pdf', externalId,
	});
	assert.equal(newInvoice.useExisting, false);
});

test('the submission path handles queued, inline and uncertain results without resubmitting', () => {
	const prior = { 'Check Invoice Settings': { externalId } };
	const capture = (input) => runCode(sheetsWorkflow, 'Capture Submission', input, { prior })[0];
	assert.equal(capture({ documentId, status: 'queued' }).documentId, documentId);
	assert.equal(capture({ id: documentId, status: 'ready' }).outcome, 'continue');
	assert.equal(capture({ error: 'HTTP error' }).externalId, externalId);
	assert.equal(capture({ error: 'HTTP error' }).outcome, 'review');
	assert.deepEqual(capture({ id: documentId, status: 'failed_preflight' }), {
		outcome: 'review',
		reason: 'FoliGrid could not open the submitted file. Check the saved document and the source file.',
		externalId,
		documentId,
		status: 'failed_preflight',
	});
});

test('the workflow stops after six GET lookups and CSV checks only once', () => {
	const pending = { id: documentId, status: 'processing' };
	for (let runIndex = 0; runIndex < 5; runIndex++) {
		assert.equal(inspect(sheetsWorkflow, pending, runIndex).outcome, 'pending');
	}
	assert.equal(inspect(sheetsWorkflow, pending, 5).outcome, 'review');
	assert.equal(inspect(csvWorkflow, pending).outcome, 'review');
	assert.equal(node(sheetsWorkflow, 'Wait Five Seconds').parameters.amount, 5);
	assert.equal(sheetsWorkflow.connections['Wait Five Seconds'].main[0][0].node, 'Get Invoice');
});

test('the Google Sheets tab rejects missing columns and matches existing rows using a literal key', () => {
	const verified = inspect(sheetsWorkflow, invoice);
	const rows = runCode(sheetsWorkflow, 'Prepare Sheet Rows', verified);
	const sheet = node(sheetsWorkflow, 'Send Verified Lines to Google Sheets');
	assert.equal(sheet.parameters.operation, 'appendOrUpdate');
	assert.deepEqual(sheet.parameters.columns.matchingColumns, ['row_key']);
	assert.equal(sheet.parameters.options.cellFormat, 'RAW');
	assert.equal(sheet.parameters.options.handlingExtraData, 'error');
	const headers = sheet.parameters.columns.schema.map((column) => column.id);
	assert.deepEqual(Object.keys(rows[0]), headers);
	const guide = readFileSync(path.join(templateDirectory, 'WORKFLOW-GUIDE.md'), 'utf8');
	assert.ok(guide.includes(headers.join('\t')));
	const [failure] = runCode(sheetsWorkflow, 'Sheet Delivery Needs Attention', {}, {
		prior: { 'Prepare Sheet Rows': rows[0] },
	});
	assert.equal(failure.documentId, documentId);
	assert.equal(failure.expectedLineCount, rows.length);
});

test('CSV preserves types, row keys and amounts while escaping formula-like source text', () => {
	const modified = structuredClone(invoice);
	modified.extractedSummary.vendor_name = '  =formula()';
	modified.extractedSummary.line_items[0].description = '\t+formula()';
	modified.extractedSummary.line_items[0].sku = '１';
	modified.extractedSummary.line_items[1].description = '＠formula()';
	modified.extractedSummary.line_items[1].unit_price = -12;
	const rows = runCode(csvWorkflow, 'Prepare CSV Rows', inspect(csvWorkflow, modified));
	assert.equal(rows[0].vendor_name, "'  =formula()");
	assert.equal(rows[0].description, "'\t+formula()");
	assert.equal(rows[0].sku, '１');
	assert.equal(rows[0].unit_price, '5.625');
	assert.equal(rows[1].description, "'＠formula()");
	assert.equal(rows[1].unit_price, -12);
	assert.equal(rows[1].row_key, documentId + ':2');
	assert.equal(node(csvWorkflow, 'Download Invoice CSV').parameters.operation, 'csv');
});

test('the canvas has a yellow overview, short section notes and pasteable sheet headers', () => {
	for (const workflow of [sheetsWorkflow, csvWorkflow]) {
		const notes = workflow.nodes.filter((entry) => entry.type === 'n8n-nodes-base.stickyNote');
		const introductions = notes.filter((note) => note.parameters.color === 1);
		assert.equal(introductions.length, 1);
		const intro = introductions[0];
		assert.match(intro.parameters.content, /^### How it works\n[\s\S]*\n### Setup\n/);
		const words = intro.parameters.content.trim().split(/\s+/).length;
		assert.ok(words >= 100 && words <= 300);
		assert.ok(notes.length >= 3);
		for (const note of notes) {
			assert.doesNotMatch(note.parameters.content, /\\[nt]/);
			if (note === intro) continue;
			assert.equal(note.parameters.color, 7);
			assert.ok(note.position[0] > intro.position[0]);
			assert.match(note.parameters.content, /^## [^\n]+\n/);
			assert.ok(note.parameters.content.trim().split(/\s+/).length < 50);
		}
	}
	const headers = node(sheetsWorkflow, 'Set Up a Private Sheet').parameters.content;
	assert.match(headers, /```tsv\nrow_key\tdocument_id\tline_number\t/);
});
