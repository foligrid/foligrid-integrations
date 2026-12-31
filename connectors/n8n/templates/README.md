# FoliGrid workflows for n8n

Choose a manual workflow. All three keep credentials in n8n.

| Goal | Workflow JSON | Requirements |
| --- | --- | --- |
| Write checked line items to Google Sheets | [Invoice to Sheets](invoice-line-items-to-google-sheets.json) | FoliGrid node and a private Google Sheet |
| Export a saved invoice without another extraction | [Invoice to CSV](existing-invoice-to-csv.json) | FoliGrid node and a document ID |
| Compare a balanced invoice with a discrepancy | [Sample invoice](extract-sample-invoice.json) | Built-in nodes and an active parser |

[Set up the verified FoliGrid node, Google Sheets and CSV workflows](WORKFLOW-GUIDE.md). Use the instructions below for the built-in example.

## Extract and verify a sample invoice with built-in nodes

This n8n workflow submits FoliGrid’s public sample invoice and shows the extracted fields, line items, and validation results. It uses n8n’s built-in nodes and runs when you select **Execute workflow**.

## Import and run

1. Download the [workflow JSON](extract-sample-invoice.json). In the n8n workflow editor, open the three-dot menu and choose **Import from File**.
2. In FoliGrid, use an isolated workspace without webhooks, alerts or auto-export. A workspace-wide subscription can receive `document.needs_review` even when the parser has no delivery destinations. Enable math checks on an active **AP Supplier Invoice** parser and paste its ID into **Invoice Settings**.
3. In FoliGrid, create a test organization API key with `extract` and `documents:read` scopes. In n8n, create an **HTTP Header Auth** credential. Set **Name** to `Authorization` and **Value** to `Bearer YOUR_FOLIGRID_API_KEY`, replacing the placeholder with your key. Select that credential in both **Submit Sample Invoice** and **Get Document**.
4. Select **Execute workflow**. Each submission creates a document in FoliGrid and can use workspace credits. Check the prior document before running the workflow again.

The default [balanced invoice PDF](https://foligrid.com/samples/invoice-balanced.pdf) is **INV-0418** from **Northstar Supply**, with three line items and a printed total of **USD 277.00**. To try a review case, use `https://foligrid.com/samples/invoice-discrepancy.pdf` and `invoice-discrepancy.pdf` as the URL and filename in **Invoice Settings**. That sample prints USD 289.00, which is USD 12.00 above its calculated total.

## Read the result in n8n

| Result node | What to inspect |
| --- | --- |
| **Verified Invoice** | Inspect `body.extractedSummary` for the invoice data. FoliGrid returned `ready` with verified arithmetic, no validation flags, and the invoice summary needed by this example. |
| **Needs Manual Review** | Inspect `body.status` and `body.validation` for discrepancies, duplicates, insufficient data, or a preflight failure. Use `body.id` to open the document in FoliGrid. |
| **Polling Limit Reached** | n8n checked the document six times, with a five-second wait before each check. Use the returned `body.id` to check whether it has finished in FoliGrid. |
| **Extraction or API Error** | Inspect `statusCode` and `body` for the API error or failed document. For a connection failure, inspect the HTTP Request node’s error in n8n. |

The workflow sends authenticated requests only to `https://api.foligrid.com`. It uses the document ID from the queued response for status checks and disables HTTP redirects. Results stay in the n8n execution. For request and response details, see the [FoliGrid API docs](https://foligrid.com/docs/api).
