# FoliGrid invoice workflows for n8n

| Workflow | Use it to |
| --- | --- |
| [Review an invoice and send verified lines to Google Sheets](invoice-line-items-to-google-sheets.json) | Submit one invoice, then send its complete set of verified line items to a private sheet. Resume delivery with a saved document ID. |
| [Export an existing invoice as CSV](existing-invoice-to-csv.json) | Look up a saved invoice and download its verified line items from n8n. The lookup uses no extraction credits. |

## Install and import

The screenshots show both workflows as imported. Warning icons on FoliGrid and Google Sheets identify nodes that need your own credentials or destination. The templates include no account details.

1. Install **FoliGrid** in n8n. Both templates use the standard **Extract Document** and **Get Document** actions from [`@foligrid/n8n-nodes-foligrid`](https://www.npmjs.com/package/@foligrid/n8n-nodes-foligrid) and are compatible with package versions **0.1.0** and **0.1.1**. On n8n Cloud, an instance owner or admin can install FoliGrid once it appears among the verified community nodes. If your instance offers **0.1.0** while a newer release rolls out, you can use these templates with that version. [Install verified community nodes](https://docs.n8n.io/integrations/community-nodes/installation/verified-install/)
2. Download one workflow JSON and import it from the workflow editor menu. Both workflows run manually. [Import a workflow](https://docs.n8n.io/workflows/export-import/)
3. In FoliGrid, create an API key for the same organization as the parser or invoice. In n8n, save it as a **FoliGrid API** credential and select it on the FoliGrid nodes. Use `documents:read` for lookups, add `extract` for new submissions, and add `parsers:read` if you want the n8n credential test to pass. [FoliGrid API documentation](https://foligrid.com/docs/api)

## Send invoice lines to Google Sheets

![The workflow checks an existing or newly submitted invoice, waits for processing, then routes every line to Sheets or the invoice to review.](invoice-line-items-to-google-sheets.png)

1. Create a private spreadsheet with a **Verified Lines** tab. Paste the following tab-separated header into cell **A1** and keep the data area contiguous. If it pastes into a single column, use **Data → Split text to columns** and select tab separation.

   ```tsv
   row_key	document_id	line_number	invoice_line_count	vendor_name	invoice_number	invoice_date	currency	sku	description	quantity	unit_price	line_total	line_tax_rate	line_tax_amount	invoice_tax_treatment	invoice_tax_amount	invoice_grand_total
   ```

2. In **Send Verified Lines to Google Sheets**, select a **Google Sheets OAuth2** credential with edit access to the spreadsheet. Select your spreadsheet under **Document**, and select **Verified Lines** under **Sheet**. Retain **Append or Update Row**, **Map Automatically**, the `row_key` match column, **Cell Format → Let n8n format**, and **Handling extra fields in input → Error**. Formatting in RAW mode keeps formula-like extracted text literal. [Google Sheets node settings](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.googlesheets/sheet-operations/#append-or-update-row)
3. In **Invoice Settings**, choose an input mode.

   - **New invoice.** Leave `documentId` blank. Enter an active **AP Supplier Invoice** `parserId` with math checks enabled, an HTTPS `fileUrl` that FoliGrid can fetch, and a unique `externalId` you can use to identify the submission. References accept 3–128 letters, digits, hyphens or underscores. To try the workflow, use the [fictional FoliGrid sample invoice](https://foligrid.com/samples/invoice-balanced.pdf). Each new submission can use FoliGrid credits.
   - **Existing invoice.** Enter `documentId`. The workflow uses **Get Invoice** and skips **Submit Invoice Once**. A key with `documents:read` is sufficient for the lookup.

4. Select **Execute workflow**. Save the document ID from **Capture Submission**, the review output or the sheet rows. While the invoice is queued or processing, the workflow makes at most six lookups, with five seconds between checks. An uncertain submission stops in **Needs Manual Review**. Check recent documents in FoliGrid using the reference before you submit again. The reference identifies the submission and does not prevent duplicates.

**Needs Manual Review** includes a reason and, when available, the document ID, status, math result and flags. Resolve the issue in FoliGrid and resume with the saved ID. If a run ends in **Sheet Delivery Needs Attention**, inspect the private sheet for partial writes and rerun by ID to update matching rows and append missing rows. Run exports one at a time. Each `row_key` identifies a document and its one-based line position. If the edited invoice has fewer lines, reconcile old rows against `invoice_line_count` before using the sheet. The workflow preserves existing rows outside the latest export.

## Download an existing invoice as CSV

![The workflow retrieves an invoice by ID and checks it before offering a CSV download or routing it to manual review.](existing-invoice-to-csv.png)

1. In **Document Settings**, enter the saved FoliGrid `documentId`, and select your FoliGrid credential in **Get Invoice**.
2. Select **Execute workflow**. This performs one lookup. If the invoice is still processing, open the **Needs Manual Review** output, then rerun after the invoice becomes ready.
3. In **Download Invoice CSV**, open **Binary** and download `data`. The CSV has one row per invoice line. Formula-like text begins with a literal apostrophe when opened as a spreadsheet. If the workflow ends in **Needs Manual Review**, use the reason and document ID to inspect the invoice in FoliGrid.

## What the workflows export

Both templates export between 1 and 200 line items when FoliGrid reports `ready`, verified math and an empty flags list, and the invoice and line fields pass completeness checks. If any line fails, the whole invoice goes to review. Optional tax fields stay blank when missing. Invoice-level tax and grand total are repeated for context across rows. Use the invoice total once per document.

Keep your n8n workflow and spreadsheet private. Use a short-lived link for a private source file and clear it from **Invoice Settings** after submission. The workflow settings disable execution-history saves. Keep the document ID before leaving the editor. Downloaded CSVs contain invoice data and should be stored with the same access restrictions as the source.
