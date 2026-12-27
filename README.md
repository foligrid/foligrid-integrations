# FoliGrid Integrations

FoliGrid extracts structured data from invoices, purchase orders, receipts, and bills of lading. This repository contains the API contract, an offline invoice extraction example, and connector source for Zapier, Make, n8n, and Pipedream Connect.

## Try an invoice check

[Compare two sample invoices without an account](https://foligrid.com/tools/invoice-pdf-to-excel). Both have the same three line items. After tax, shipping and discount, they add up to **$277**. The second PDF shows **$289**. Inspect the **$12** discrepancy, then copy the rows or download a CSV.

To see how your automation can handle both results, try the [n8n workflow](connectors/n8n/templates/) with a test parser or run the offline example below. The workflow uses built-in n8n nodes and a FoliGrid API key. Live submissions create documents and can use credits.

## Run the offline example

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

The code below is available under MIT. These packages have no public marketplace listings yet. Use the linked setup guides for local or private testing.

For instant notifications, grant `hooks:write`. The `document.ready` event requires **Auto-export verified documents** on the parser. The `document.needs_review` event works with either setting. Use `deliveryId` to handle duplicate deliveries. Before sending an invoice downstream, confirm the document is `ready`, `validation.mathStatus` is `verified`, `validation.flags` is an empty array, and the fields you need are present. Route discrepancies to a reviewer.

Keep API keys in the platform’s credential store. Use synthetic documents for testing. Source retention depends on your settings and processing route. Extracted records and copies sent to other services have separate retention policies.

| Platform | Source and capabilities |
| --- | --- |
| [Zapier](connectors/zapier/) | CLI project with Extract Document, Find Document, and instant triggers for ready and review events. |
| [Make](connectors/make/) | Custom app manifests for extraction, document retrieval and search, a general API call, and two instant triggers. |
| [n8n workflow](connectors/n8n/templates/) | Import the [sample JSON](connectors/n8n/templates/extract-sample-invoice.json) to separate verified invoices from those that need review. No community package is required. |
| [n8n node](connectors/n8n/) | Local package for URL-based extraction and document retrieval on a self-hosted instance. |
| [Pipedream Connect](connectors/pipedream/) | Extract Document and Get Document by ID. Returns routing details by default and optional invoice or purchase order fields on lookup. Private publishing requires Pipedream custom tools. |

See the [integration guides](https://foligrid.com/connect) for product workflows. Contact [FoliGrid Support](mailto:support@foligrid.com) for help.

## License

[MIT](LICENSE).
