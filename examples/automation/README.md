# Check invoice totals before writing rows to Google Sheets

[Compare the two invoices](https://foligrid.com/tools/invoice-pdf-to-excel?utm_source=github&utm_medium=referral&utm_campaign=invoice_checks&utm_content=sample_pack) or [open the public Postman examples](https://www.postman.com/telecoms-engineer-1135055-380642/foligrid-invoice-extraction-api/overview). You can inspect all five responses and both webhook bodies without an API key or credits. Sending a request uses the live FoliGrid API. Extracting a document can consume credits and trigger deliveries.

| Fictional invoice | Subtotal | Printed total | Saved response | What to do |
| --- | ---: | ---: | --- | --- |
| [INV-0418](https://foligrid.com/samples/invoice-balanced.pdf) | $250 | $277 | [Totals match](https://www.postman.com/telecoms-engineer-1135055-380642/foligrid-invoice-extraction-api/http-example/75q1xnj/inv-0418-totals-match) | Send three rows to the sheet after verification. |
| [INV-0419](https://foligrid.com/samples/invoice-discrepancy.pdf) | $250 | $289 | [$12 discrepancy](https://www.postman.com/telecoms-engineer-1135055-380642/foligrid-invoice-extraction-api/http-example/p8g4mhn/inv-0419-12-discrepancy) | Ask a reviewer to check the difference against the original PDF. |

Both invoices add $20 tax and $12 shipping, then subtract a $5 discount. The second example preserves the printed $289 so the reviewer can see what went wrong.

## Inspect the requests in Postman

To use your own copy, import [FoliGrid.postman_collection.json](FoliGrid.postman_collection.json) into a private workspace. Expand each request and open its saved examples. The collection contains no credentials or scripts. The IDs in the examples are fictional.

For a live test, use an isolated workspace without webhooks, alerts or auto-export. Enable math checks on the invoice parser. Workspace-wide subscriptions can receive `document.needs_review` even when the parser has no delivery destinations.

Supply `foligridApiKey` through a private local secret. Never put a real key in the collection, cURL snippets or screenshots. Keep redirects off. Send one request at a time and update the variables manually.

1. **List Active Parsers** requires `parsers:read`. Copy the intended parser's `id` into `parserId`.
2. **Extract Document** requires `extract` or `documents:write`. Set `sample` to `balanced` or `discrepancy`. Submit once. Copy `documentId` from HTTP 202 or `id` from an immediate HTTP 200 into `documentId`. A timeout can occur after acceptance. Check the parser inbox before resubmitting.
3. **Get Document by ID** requires `documents:read`. Match the returned `id` and `parserId`. For `queued` or `processing`, wait at least three seconds between lookups. Stop after 30 reads or two minutes and follow up using the ID. Keep requests on `https://api.foligrid.com`.

### What a live test costs

API access is included in the 14-day trial (50 credits total) and every [paid FoliGrid plan](https://foligrid.com/pricing?utm_source=github&utm_medium=referral&utm_campaign=invoice_checks). All API keys in a workspace share its request limit and credit balance.

Reading a saved example uses neither. Listing parsers and checking a document by ID count toward the request limit and use no extraction credits. Each completed PDF extraction uses one credit per page, including documents marked `needs_review`. Processing both one-page samples once leaves **48 of 50** trial credits if you started with the full allowance.

HTTP 202 confirms that a job was queued. Check the final status before exporting. If the balance cannot cover the whole PDF, the queued job can finish as `failed` with `QUOTA_EXCEEDED`. Check the balance and original document ID before retrying. A new submission can create another charge.

## Build the three actions in Pabbly Connect

The [Pabbly cURL importer](https://docs.pabbly.com/pabbly/doc/import-curl-request.19077) accepts one request at a time in an existing developer app. Paste each example under **Create New Action**. The snippets omit authentication. Configure the app connection to supply the Bearer header securely. Replace the sample IDs with mapped inputs and the two file fields with the incoming HTTPS URL and filename. Keep the API host fixed. Check how the editor handles HTTP 202, the response fields and redaction before using real data.

### List Active Parsers

```sh
curl --request GET 'https://api.foligrid.com/v1/parsers?status=active' \
  --header 'Accept: application/json'
```

### Extract Document

```sh
curl --request POST 'https://api.foligrid.com/v1/parsers/prs_demo/extract?sync=false' \
  --header 'Accept: application/json' \
  --header 'Content-Type: application/json' \
  --data-raw '{"fileUrl":"https://foligrid.com/samples/invoice-balanced.pdf","filename":"invoice-balanced.pdf"}'
```

### Get Document by ID

```sh
curl --request GET 'https://api.foligrid.com/v1/documents/doc_demo_balanced' \
  --header 'Accept: application/json'
```

## Connect a trigger and map the rows

Use [Document Ready](document.ready.json) and [Document Needs Review](document.needs_review.json) as unsigned, fictional mapping samples. For a live connection, use `hooks:write` to create one `POST /v1/hooks` subscription per event with `event`, `parserId` and the platform's HTTPS `targetUrl`. Store the returned signing secret securely and retain `hookId` for `DELETE /v1/hooks/{hookId}`. Verify signatures before handling live deliveries. Where secure verification is unavailable, use the bounded lookup flow above. [API reference](https://foligrid.com/docs/api)

- `document.ready` requires **Auto-export verified documents** on the parser. Re-read the document by `id`. Require `status = ready`, `validation.mathStatus = verified`, an empty `validation.flags` array and the expected invoice fields before writing rows.
- `document.needs_review` can also fire when auto-export is off. Route exceptions to a reviewer with the invoice number and document ID. If a check is missing or a duplicate is suspected, hold the export. Stop for failed or rejected documents.
- Deduplicate webhook retries by `deliveryId`. Iterate over `extractedSummary.line_items`. Use the document ID and line position as the row key. Map `invoice_number` and `currency` from `extractedSummary` and `sku`, `qty`, `unit_price` and `line_total` from each item. Write text as literal values. Store the invoice total once in a header record.

Run `node --test automation-kit.test.mjs` from the parent directory for offline checks. The kit supplies request and field mappings. A published integration requires a separate platform review.
