import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { API_ORIGIN, API_TIMEOUT_MS, bearerHeaders, CREDENTIAL_NAME } from '../../foligridApi';

const ID_PATTERN = /^[a-zA-Z0-9_-]{3,128}$/;

const documentIdProperty: INodeProperties = {
	displayName: 'Document ID',
	name: 'documentId',
	type: 'string',
	required: true,
	default: '',
	description: 'The documentId from a queued extraction or the ID of an existing document',
};

function isValidId(value: unknown): value is string {
	return typeof value === 'string' && ID_PATTERN.test(value);
}

function isHttpsFileUrl(value: unknown): value is string {
	if (typeof value !== 'string') return false;

	try {
		const url = new URL(value);
		return url.protocol === 'https:' && !url.username && !url.password && !url.hash;
	} catch {
		return false;
	}
}

async function requestDocument(
	context: IExecuteFunctions,
	itemIndex: number,
	request: Pick<IHttpRequestOptions, 'method' | 'url' | 'body' | 'qs'>,
): Promise<IDataObject> {
	const node = context.getNode();
	let headers: IDataObject;
	try {
		const credentials = await context.getCredentials(CREDENTIAL_NAME, itemIndex);
		headers = bearerHeaders(credentials.apiKey);
	} catch {
		throw new NodeOperationError(node, 'Enter a valid FoliGrid API key.', { itemIndex });
	}
	let response: { statusCode: number; body: unknown };

	try {
		response = await context.helpers.httpRequest({
			...request,
			headers,
			disableFollowRedirect: true,
			maxRedirects: 0,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
			json: true,
			timeout: API_TIMEOUT_MS,
		});
	} catch {
		throw new NodeOperationError(node, 'Could not reach the FoliGrid API.', { itemIndex });
	}

	const { statusCode, body } = response;
	if (statusCode >= 300 && statusCode < 400) {
		throw new NodeOperationError(node, 'The FoliGrid API returned an unexpected redirect.', {
			itemIndex,
		});
	}
	const isExtract = request.method === 'POST';
	const isQueued = isExtract && statusCode === 202;
	const isPreflightFailure = isExtract && statusCode === 422;
	if (statusCode !== 200 && !isQueued && !isPreflightFailure) {
		throw new NodeOperationError(node, `The FoliGrid API request failed (HTTP ${statusCode}).`, {
			itemIndex,
		});
	}
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		throw new NodeOperationError(node, 'The FoliGrid API returned an invalid document response.', {
			itemIndex,
		});
	}
	const document = body as IDataObject;
	if (
		typeof document[isQueued ? 'documentId' : 'id'] !== 'string' ||
		typeof document.status !== 'string' ||
		(isQueued && document.status !== 'queued' && document.status !== 'processing') ||
		(isPreflightFailure && document.status !== 'failed_preflight')
	) {
		throw new NodeOperationError(node, 'The FoliGrid API returned an invalid document response.', {
			itemIndex,
		});
	}

	return document;
}

export class FoliGrid implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'FoliGrid',
		name: 'foliGrid',
		icon: { light: 'file:foligrid.svg', dark: 'file:foligrid.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Extract structured data from documents and retrieve extraction results',
		defaults: { name: 'FoliGrid' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: CREDENTIAL_NAME, required: true }],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Extract Document', value: 'extract', action: 'Extract a document' },
					{ name: 'Get Document', value: 'get', action: 'Get a document' },
				],
				default: 'extract',
				displayOptions: { show: { '@tool': [false] } },
			},
			{
				displayName: 'Parser ID',
				name: 'parserId',
				type: 'string',
				required: true,
				default: '',
				description: 'ID of the FoliGrid parser to use',
				displayOptions: { show: { '@tool': [false], operation: ['extract'] } },
			},
			{
				displayName: 'File URL',
				name: 'fileUrl',
				type: 'string',
				required: true,
				default: '',
				description: 'Public or pre-signed HTTPS URL for the PDF, PNG, or JPG file',
				displayOptions: { show: { '@tool': [false], operation: ['extract'] } },
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { '@tool': [false], operation: ['extract'] } },
				options: [
					{
						displayName: 'External Reference ID',
						name: 'externalId',
						type: 'string',
						default: '',
						description: 'Reference used to associate the document with another system',
					},
					{
						displayName: 'Filename',
						name: 'filename',
						type: 'string',
						default: '',
						description: 'Filename to use for the submitted document',
					},
					{
						displayName: 'Wait for a Synchronous Result',
						name: 'sync',
						type: 'boolean',
						default: false,
						description: 'Whether to request an immediate result when supported by FoliGrid',
					},
				],
			},
			{
				...documentIdProperty,
				displayOptions: { show: { '@tool': [false], operation: ['get'] } },
			},
			{
				...documentIdProperty,
				displayOptions: { show: { '@tool': [true] } },
			},
			{
				displayName: 'Tool Description',
				name: 'toolDescription',
				type: 'hidden',
				default: 'Get an existing FoliGrid document by ID, including its status and available results.',
				displayOptions: { show: { '@tool': [true] } },
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const output: INodeExecutionData[] = [];
		const input = this.getInputData();
		const node = this.getNode();
		const isTool = this.isToolExecution?.() || node.type.split('.').pop() === 'foliGridTool';

		for (let itemIndex = 0; itemIndex < input.length; itemIndex++) {
			try {
				// The tool has no operation field. Reject an injected value without evaluating it.
				const operation = isTool
					? this.getNodeParameter('operation', itemIndex, 'get', { rawExpressions: true })
					: this.getNodeParameter('operation', itemIndex);
				if (isTool && operation !== 'get') {
					throw new NodeOperationError(node, 'FoliGrid Tool only supports Get Document.', {
						itemIndex,
					});
				}
				let document: IDataObject;
				switch (operation) {
					case 'extract': {
						const parserId = this.getNodeParameter('parserId', itemIndex);
						if (!isValidId(parserId)) {
							throw new NodeOperationError(this.getNode(), 'Enter a valid parser ID.', {
								itemIndex,
							});
						}
						const fileUrl = this.getNodeParameter('fileUrl', itemIndex);
						if (!isHttpsFileUrl(fileUrl)) {
							throw new NodeOperationError(
								this.getNode(),
								'Enter a public or pre-signed HTTPS file URL.',
								{ itemIndex },
							);
						}
						const { filename, externalId, sync } = this.getNodeParameter(
							'options',
							itemIndex,
							{},
						) as IDataObject;

						document = await requestDocument(this, itemIndex, {
							method: 'POST',
							url: `${API_ORIGIN}/v1/parsers/${parserId}/extract`,
							qs: { sync: sync === true },
							body: {
								fileUrl,
								...(filename ? { filename } : {}),
								...(externalId ? { externalId } : {}),
							},
						});
						break;
					}
					case 'get': {
						const documentId = this.getNodeParameter('documentId', itemIndex);
						if (!isValidId(documentId)) {
							throw new NodeOperationError(this.getNode(), 'Enter a valid document ID.', {
								itemIndex,
							});
						}
						document = await requestDocument(this, itemIndex, {
							method: 'GET',
							url: `${API_ORIGIN}/v1/documents/${documentId}`,
						});
						break;
					}
					default:
						throw new NodeOperationError(this.getNode(), 'Select a supported operation.', {
							itemIndex,
						});
				}

				output.push({ json: document, pairedItem: { item: itemIndex } });
			} catch (error) {
				const safeError =
					error instanceof NodeOperationError
						? error
						: new NodeOperationError(this.getNode(), 'The FoliGrid operation failed.', {
								itemIndex,
							});
				if (!this.continueOnFail()) {
					throw safeError;
				}

				output.push({ json: { error: safeError.message }, pairedItem: { item: itemIndex } });
			}
		}

		return [output];
	}
}
