# FoliGrid Integrations

FoliGrid extracts structured data from invoices, purchase orders, receipts, and bills of lading. This repository contains the API contract, an offline invoice extraction example, and connector source for Zapier, Make, n8n, Pipedream Connect, and Microsoft Power Automate.

## Try an invoice check

[Compare two sample invoices without an account](https://foligrid.com/tools/invoice-pdf-to-excel). Both have the same three line items. After tax, shipping and discount, they add up to **$277**. The second PDF shows **$289**. Inspect the **$12** discrepancy, then copy the rows or download a CSV.

Choose a way to try the review step.

- **Postman, with saved responses.** [Compare the two invoices in Postman](https://www.postman.com/telecoms-engineer-1135055-380642/foligrid-invoice-extraction-api/overview) without a key or credits. The [setup guide](examples/automation/) includes the downloadable collection, live credit rules, three cURL examples for Pabbly Connect and sample webhook bodies.
- **Make, with sample data.** [Import the blueprint](connectors/make/templates/) and run it once. Only the flagged invoice reaches the summary. No FoliGrid key is required. Make credits apply.
- **n8n and Google Sheets.** [Send verified invoice lines to a private sheet](connectors/n8n/templates/WORKFLOW-GUIDE.md#send-invoice-lines-to-google-sheets). Submit a new file once or resume from a saved ID.
- **n8n and CSV.** [Download an existing invoice as CSV](connectors/n8n/templates/WORKFLOW-GUIDE.md). Use a document ID to fetch the result without another extraction.
- **n8n with built-in nodes.** [Try the original sample workflow](connectors/n8n/templates/#extract-and-verify-a-sample-invoice-with-built-in-nodes). Live extractions can use FoliGrid credits.
- **Node.js, offline.** Run the command below to see both results without an account or network access.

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

FoliGrid is a verified community node on n8n Cloud. The source and examples below are available under the MIT license. Check each guide for installation and availability on its platform.

For instant notifications, grant `hooks:write`. The `document.ready` event requires **Auto-export verified documents** on the parser. The `document.needs_review` event works with either setting. Use `deliveryId` to handle duplicate deliveries. Before sending an invoice downstream, confirm the document is `ready`, `validation.mathStatus` is `verified`, `validation.flags` is an empty array, and the fields you need are present. Route discrepancies to a reviewer.

Keep API keys in the platform’s credential store. Use synthetic documents for testing. Source retention depends on your settings and processing route. Extracted records and copies sent to other services have separate retention policies.

| Platform | Source and capabilities |
| --- | --- |
| [Zapier](connectors/zapier/) | CLI project with Extract Document, Find Document, and instant triggers for ready and review events. |
| [Make blueprint](connectors/make/templates/) | A JSON filter and review summary using built-in Make modules and two sample invoices. |
| [Make](connectors/make/) | Custom app manifests for extraction, document retrieval and search, a general API call, and two instant triggers. |
| [n8n workflow](connectors/n8n/templates/) | Import the [sample JSON](connectors/n8n/templates/extract-sample-invoice.json) to separate verified invoices from those that need review. No community package is required. |
| [n8n node](connectors/n8n/) | Verified community node for n8n Cloud and self-hosted n8n. [Import the Google Sheets and CSV workflows](connectors/n8n/templates/WORKFLOW-GUIDE.md). |
| [Pipedream Connect](connectors/pipedream/) | Extract Document and Get Document by ID. Returns routing details by default and optional invoice or purchase order fields on lookup. Private publishing requires Pipedream custom tools. |
| [Microsoft Power Automate](connectors/power-automate/) | Custom connector definition for listing active parsers, extracting documents and retrieving data by ID. Validated as Swagger 2.0. Tenant testing and Microsoft certification are pending. |

See the [integration guides](https://foligrid.com/connect) for product workflows. Contact [FoliGrid Support](mailto:support@foligrid.com) for help.

## License

[MIT](LICENSE).
