const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { dirname, join, relative } = require('node:path');
const { createRequire } = require('node:module');
const { test } = require('node:test');

const consumerRoot = process.cwd();
const consumerRequire = createRequire(join(consumerRoot, 'package.json'));
const nock = consumerRequire('nock');
nock.disableNetConnect();

const { PackageDirectoryLoader } = consumerRequire(
	'n8n-core/dist/nodes-loader/package-directory-loader',
);
const { getRequestHelperFunctions } = consumerRequire(
	'n8n-core/dist/execution-engine/node-execution-context/utils/request-helpers/factory',
);

const packageName = '@foligrid/n8n-nodes-foligrid';
const packageManifest = consumerRequire(`${packageName}/package.json`);
const packageDirectory = dirname(consumerRequire.resolve(`${packageName}/package.json`));
const officialOrigin = 'https://api.foligrid.com';
const externalOrigin = 'https://external.example.invalid';
const auth = 'Bearer synthetic-demo-key';

test('the local archive contains only the runtime, brand icon, manifest, and README', () => {
	const files = readdirSync(packageDirectory, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => relative(packageDirectory, join(entry.parentPath, entry.name)))
		.sort();
	assert.deepEqual(files, [
		'LICENSE',
		'README.md',
		'dist/credentials/FoliGridApi.credentials.js',
		'dist/foligridApi.js',
		'dist/nodes/FoliGrid/FoliGrid.node.js',
		'dist/nodes/FoliGrid/FoliGrid.node.json',
		'dist/nodes/FoliGrid/foligrid.svg',
		'package.json',
	]);
	assert.equal(packageManifest.name, packageName);
	assert.equal(packageManifest.dependencies, undefined);
});

test('n8n loads the installed package and blocks redirects in execution and credential checks', async () => {
	const loader = new PackageDirectoryLoader(packageDirectory);
	await loader.loadAll();
	const node = loader.nodeTypes.foliGrid.type;
	const credential = loader.credentialTypes.foliGridApi.type;
	const nodeInfo = { name: 'FoliGrid', type: `${packageName}.foliGrid`, typeVersion: 1 };
	const codex = consumerRequire(`${packageName}/dist/nodes/FoliGrid/FoliGrid.node.json`);

	assert.equal(loader.packageName, packageName);
	assert.equal(codex.node, nodeInfo.type);
	assert.equal(node.description.name, 'foliGrid');
	assert.equal(node.description.usableAsTool, undefined);
	assert.equal(credential.name, 'foliGridApi');
	assert.equal(credential.restrictToSupportedNodes, true);
	assert.deepEqual(credential.supportedNodes, [node.description.name]);

	const helpers = getRequestHelperFunctions({}, nodeInfo, {});
	const data = { apiKey: 'synthetic-demo-key' };
	const testCredential = async () => {
		const request = await credential.authenticate(data, credential.test.request);
		return await helpers.httpRequest({ ...request, returnFullResponse: true });
	};
	const fileUrl = 'https://files.example.invalid/demo.pdf';
	const execute = (parameters) =>
		node.execute.call({
			helpers,
			getInputData: () => [{ json: {} }],
			getNode: () => nodeInfo,
			getNodeParameter: (name, _index, fallback) => parameters[name] ?? fallback,
			getCredentials: async () => data,
			continueOnFail: () => false,
		});

	const api = nock(officialOrigin, { reqheaders: { authorization: auth } });
	api
		.post('/v1/parsers/prs_demo/extract', { fileUrl })
		.query({ sync: 'false' })
		.reply(202, { documentId: 'doc_demo', status: 'queued' });
	api.get('/v1/documents/doc_demo').reply(200, { id: 'doc_demo', status: 'ready' });
	api.get('/v1/parsers').reply(200, { parsers: [] });

	const [[job]] = await execute({ operation: 'extract', parserId: 'prs_demo', fileUrl });
	assert.equal(job.json.documentId, 'doc_demo');
	const [[document]] = await execute({ operation: 'get', documentId: job.json.documentId });
	assert.equal(document.json.status, 'ready');
	assert.equal((await testCredential()).statusCode, 200);

	let redirectsFollowed = 0;
	const recordUnexpectedRequest = () => {
		redirectsFollowed++;
		return [200, {}];
	};

	for (const [statusCode, location] of [
		[302, '/v1/elsewhere'],
		[307, `${externalOrigin}/target`],
	]) {
		api
			.post('/v1/parsers/prs_demo/extract', { fileUrl })
			.query({ sync: 'false' })
			.reply(statusCode, '', { location });
		api.get('/v1/documents/doc_demo').reply(statusCode, '', { location });
		api.get('/v1/parsers').reply(statusCode, '', { location });
		nock(officialOrigin).get('/v1/elsewhere').optionally().reply(recordUnexpectedRequest);
		nock(externalOrigin).get('/target').optionally().reply(recordUnexpectedRequest);
		nock(externalOrigin).post('/target').optionally().reply(recordUnexpectedRequest);

		await assert.rejects(execute({ operation: 'extract', parserId: 'prs_demo', fileUrl }), {
			message: 'The FoliGrid API returned an unexpected redirect.',
		});
		await assert.rejects(execute({ operation: 'get', documentId: job.json.documentId }), {
			message: 'The FoliGrid API returned an unexpected redirect.',
		});
		await assert.rejects(testCredential(), new RegExp(`status code ${statusCode}`, 'i'));
	}

	assert.equal(redirectsFollowed, 0);
	assert.equal(nock.isDone(), true, nock.pendingMocks().join(', '));
});
