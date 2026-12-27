# FoliGrid Integrations

FoliGrid extracts structured data from invoices, purchase orders, receipts, and bills of lading. This repository contains the API contract, an offline invoice extraction example, and connector source for Zapier, Make, and n8n.

## Start with an offline example

From the root of this repository, run the following with Node.js 22 or newer.

```sh
node examples/invoice-extraction.mjs
```

The demo uses simulated API responses to show how a balanced invoice moves forward and how a $12 discrepancy routes to manual review. See the [invoice example guide](examples/README.md) for the API exchange and instructions for optionally trying the public sample PDFs with your own workspace.

## Use the API

The public REST API is available at `https://api.foligrid.com/v1/`. Create an organization API key under **Integrations → API Keys**. Grant `parsers:read` to list parsers, `extract` or `documents:write` to submit a document, and `documents:read` to retrieve it.

Submit an extraction to `POST /v1/parsers/{id}/extract`. A completed submission returns HTTP 200 with the document. A queued submission returns HTTP 202 with a `documentId`. Use that ID with `GET /v1/documents/{id}` until the document leaves `queued` or `processing`.

- [OpenAPI 3.1 JSON](openapi/openapi.json) and [YAML](openapi/v1.yaml)
- [API reference](https://foligrid.com/docs/api) and [hosted OpenAPI JSON](https://foligrid.com/openapi.json)
- [Agent integration guide](SKILL.md) and [LLM discovery index](llms.txt)
- [Security and source retention](https://foligrid.com/security) and [privacy policy](https://foligrid.com/privacy)

## Connectors

These are source packages for testing. They are not listed in the Zapier, Make, or n8n directories. The n8n package is available here under MIT for local installation.

For instant notifications, grant `hooks:write`. The `document.ready` event requires **Auto-export verified documents** on the parser. The `document.needs_review` event works with either setting. Use `deliveryId` to handle duplicate deliveries.

Keep API keys in the platform’s credential store. Use synthetic documents for testing. Source retention depends on your settings and processing route. Extracted records and copies sent to other services have separate retention policies.

| Platform | Source and capabilities |
| --- | --- |
| [Zapier](connectors/zapier/) | CLI project with Extract Document, Find Document, and instant triggers for ready and review events. |
| [Make](connectors/make/) | Custom app manifests for extraction, document retrieval and search, a general API call, and two instant triggers. |
| [n8n](connectors/n8n/) | Local community node package for URL-based extraction and document retrieval on a self-hosted instance. |

See the [integration guides](https://foligrid.com/connect) for product workflows. Contact [FoliGrid Support](mailto:support@foligrid.com) for help.

## License

[MIT](LICENSE).
