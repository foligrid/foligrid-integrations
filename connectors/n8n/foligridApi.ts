export const API_ORIGIN = 'https://api.foligrid.com';
export const API_TIMEOUT_MS = 120_000;
export const CREDENTIAL_NAME = 'foliGridApi';

export function bearerHeaders(apiKey: unknown) {
	if (typeof apiKey !== 'string' || !/^[A-Za-z0-9._~+/-]+=*$/.test(apiKey)) {
		throw new Error('Enter a valid FoliGrid API key.');
	}

	return { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
}
