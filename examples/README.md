# Extract an invoice with the FoliGrid API

Use the same workflow for a balanced invoice and one with a $12 discrepancy. The example submits a public sample PDF URL, waits for the document, and shows which result can move forward.

[Try the invoice samples in your browser](https://foligrid.com/tools/invoice-pdf-to-excel?utm_source=github&utm_medium=referral&utm_campaign=invoice_checks&utm_content=sample_pack)

Building an integration? [Inspect both saved responses in Postman](https://www.postman.com/telecoms-engineer-1135055-380642/foligrid-invoice-extraction-api/overview) without a key or credits. You can also [download the collection](automation/FoliGrid.postman_collection.json) or [copy the three cURL actions and webhook examples](automation/).

## 1. Run the offline demo

Open a terminal in this directory and use Node.js 22 or newer. No packages or API key are required.

```sh
node invoice-extraction.mjs
```

Both runs use simulated API responses for the fictional Northstar Supply invoices. The demo makes zero network requests and uses zero credits. The credit count in the output is an example API value.

## 2. Check the results

Compare the output with [expected-results.json](expected-results.json). Both invoices have three lines totaling $250.00. Adding $20.00 tax and $12.00 shipping, then subtracting a $5.00 discount, gives $277.00.

| Public sample | Printed total | Status | Route |
| --- | ---: | --- | --- |
| [Balanced invoice · INV-0418](https://foligrid.com/samples/invoice-balanced.pdf) | $277.00 | `ready` | `ready_for_delivery` |
| [Invoice with a discrepancy · INV-0419](https://foligrid.com/samples/invoice-discrepancy.pdf) | $289.00 | `needs_review` | `manual_review` |

The discrepancy result includes `MATH_MISMATCH` and a `mathDiff` of `12`. The printed total stays at $289.00 so a reviewer can compare it with the PDF. The fixture models the tax as added separately. Live extraction and math results can vary with the parser settings and what it reads from the source.

## 3. Follow the API exchange

The script sends `POST /v1/parsers/{id}/extract?sync=false` with a JSON `fileUrl` and `filename`. On HTTP `202`, it takes the returned `documentId` and polls `GET /v1/documents/{id}` on the FoliGrid API origin while the status is `queued` or `processing`. It also accepts a terminal document returned directly with HTTP `200` or a `failed_preflight` document returned with HTTP `422`.

Live polling waits three seconds between requests and stops after 30 reads or two minutes for the entire run. Each request has a 25-second timeout. If polling stops before completion, look up the returned document ID in your workspace before submitting again. A timed-out submission may also have been accepted, so check the parser's inbox before retrying. [FoliGrid API reference](https://foligrid.com/docs/api)

## 4. Run one sample live

Use a dedicated invoice parser with math validation enabled. For a dry run in your workspace, use a parser with no connected delivery destinations, webhook subscriptions, or review notifications. Live processing creates a document, may consume extraction credits, and can trigger any automation configured for the parser.

From **Integrations → API Keys**, create an organization key with `extract` (or `documents:write`) and `documents:read` permissions. Set it as `FOLIGRID_API_KEY` using your secret manager or a hidden terminal prompt. The example below works in Bash or Zsh.

```bash
export FOLIGRID_PARSER_ID=prs_your_parser_id
read -rs FOLIGRID_API_KEY
export FOLIGRID_API_KEY
node invoice-extraction.mjs --live balanced
unset FOLIGRID_API_KEY
```

Paste the key at the hidden prompt and press Enter. Use `--live discrepancy` to submit the other sample. Each live command submits one sample. Keep your key out of source control and command-line arguments.

## 5. Connect a delivery workflow

Use `ready_for_delivery` to stage a draft bill or spreadsheet row. The example requires `ready`, verified math, and an empty flag list before taking this route. Store the document ID with the draft to avoid creating it again. Route `manual_review` to a person who can check the source PDF, and stop on `rejected_duplicate`, `failed_preflight`, or `failed`. The script prints the proposed route and extracted summary fields. It makes no export or deletion requests.

To replace polling in a recurring workflow, subscribe to the signed `document.ready` and `document.needs_review` events on your parser. Verify the webhook signature, retrieve the document, and apply the same routing rules before writing to your destination. [FoliGrid API reference](https://foligrid.com/docs/api)

Run the offline checks with `node --test invoice-extraction.test.mjs automation-kit.test.mjs`.
