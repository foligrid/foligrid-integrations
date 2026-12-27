import type {
	IAuthenticate,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

import { API_ORIGIN, bearerHeaders, CREDENTIAL_NAME } from '../foligridApi';

const TEST_URL = `${API_ORIGIN}/v1/parsers`;

export class FoliGridApi implements ICredentialType {
	name = CREDENTIAL_NAME;

	displayName = 'FoliGrid API';

	icon = {
		light: 'file:../nodes/FoliGrid/foligrid.svg',
		dark: 'file:../nodes/FoliGrid/foligrid.svg',
	} as const;

	documentationUrl = 'https://foligrid.com/docs/api';

	restrictToSupportedNodes = true as const;

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description: 'Create an API key in FoliGrid under Integrations → API Keys',
		},
	];

	authenticate: IAuthenticate = async (credentials, requestOptions) => {
		if (requestOptions.url !== TEST_URL || requestOptions.method !== 'GET') {
			throw new Error('FoliGrid credentials can only be tested against the FoliGrid API.');
		}

		return {
			...requestOptions,
			headers: bearerHeaders(credentials.apiKey),
			disableFollowRedirect: true,
			maxRedirects: 0,
			timeout: 15_000,
		};
	};

	test: ICredentialTestRequest = {
		request: {
			method: 'GET',
			url: TEST_URL,
		},
		rules: [
			{
				type: 'responseCode',
				properties: { value: 401, message: 'FoliGrid rejected the API key.' },
			},
			{
				type: 'responseCode',
				properties: { value: 403, message: 'The API key needs the parsers:read permission.' },
			},
		],
	};
}
