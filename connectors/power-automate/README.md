# FoliGrid for Microsoft Power Automate

Import [apiDefinition.swagger.json](apiDefinition.swagger.json) into your Power Platform environment to list active FoliGrid parsers, submit invoices and purchase orders, and retrieve the extraction and its validation results. This is a custom connector prototype for your environment.

## Import and connect

1. Open **Solutions** in Power Automate or Power Apps and choose a solution in your intended environment.
2. Select **New → Automation → Custom connector → Import an OpenAPI file**. Name the connector **FoliGrid** and select `apiDefinition.swagger.json`.
3. Confirm that **General** shows HTTPS, host `api.foligrid.com`, and base URL `/v1`. In **Security**, confirm **API key**, parameter name `Authorization`, and parameter location **Header**, then create the connector.
4. In the **Test** tab, create a connection. Enter `Bearer <your FoliGrid API key>` with one space after `Bearer`. Use an organization key with `parsers:read`, `documents:read`, and either `extract` or `documents:write`. Keep the key in the connection credential field.
5. Run **List Active Parsers** to check the connection. Check your Power Automate license and your environment's data policies if custom connectors are restricted.

[Microsoft's import guide](https://learn.microsoft.com/en-us/connectors/custom-connectors/define-openapi-definition) · [Connection parameters](https://learn.microsoft.com/en-us/connectors/custom-connectors/connection-parameters) · [Power Automate limits and licensing](https://learn.microsoft.com/en-us/power-automate/limits-and-config) · [FoliGrid API](https://foligrid.com/docs/api)

## Submit and retrieve a document

- **List Active Parsers** returns the IDs and names available to your organization. If the parser picker is empty, check the key's parser-read permission and enter a known active parser ID as a custom value.
- **Extract Document From URL** accepts a direct, publicly reachable HTTPS PDF or image URL. Give a file name with its actual extension when the source is an image or the URL has an opaque path. For private documents, use a short-lived, narrowly scoped download URL and secure the steps that receive it or the extracted values with **Secure inputs** and **Secure outputs**.
- **Get Document** takes a FoliGrid document ID and returns its status, validation, and available extraction. The connector uses the same FoliGrid API host for every action. Use the ID from the extraction response with **Get Document** and leave `pollUrl` unused.

Set **Retry policy** to **None** on the extraction action before running a flow. If the action offers an **Asynchronous pattern** setting, turn it off so the flow can read the original response. An HTTP `202` can be a successful submission with more work pending. [Cloud flows designer](https://learn.microsoft.com/en-us/power-automate/flows-designer) · [Asynchronous pattern settings](https://learn.microsoft.com/en-us/azure/logic-apps/logic-apps-workflow-actions-triggers#run-actions-in-a-synchronous-operation-pattern)

| Extraction outcome | What the flow should do |
| --- | --- |
| `200` | Save body `id`, then run **Get Document**. |
| `202` | Save body `documentId`. In a bounded **Do until** loop, wait between **Get Document** calls while the status is `queued` or `processing`. If the wait limit is reached, retain the ID for later lookup. |
| `422` | Use a **Run after** failure branch. With `id` and `status: failed_preflight`, keep the ID and inspect `creditsCharged` and `errorCode`. With `code` and `error`, the upload was rejected before a document was available. Send either case for review. |
| `503` with `QUEUE_STATUS_UNKNOWN` | Save `details.documentId` and look up that document. |
| Timeout or other unconfirmed submission | Mark the result uncertain and reconcile it in the FoliGrid Inbox before a manual resubmission. |

On the successful branch, the Power Automate expression `coalesce(body('Extract_Document_From_URL')?['documentId'], body('Extract_Document_From_URL')?['id'])` reads either ID. Replace the action name with the name shown in the flow's code view. If the result is empty, send it for reconciliation. [Workflow expression reference](https://learn.microsoft.com/en-us/azure/logic-apps/expression-functions-reference)

## Route verified data

Pass a document onward only when **Get Document** returns `status = ready`, `validation.mathStatus = verified`, and an empty `validation.flags` array. Missing validation, discrepancy flags, and any other warnings go to review. Check that the extracted fields required by your destination are present before writing the record.

Invoice and purchase order headers are in `extractedSummary`, including `vendor_name`, `invoice_number` or `po_number`, `currency`, and `grand_total`. Use `extractedSummary.line_items` as the input to **Apply to each** when present. The input parser determines which fields are available. Read parser-specific fields from the raw **Get Document** body.

## Prevent duplicate submissions

Use the source event or file version identifier together with the organization and parser IDs as a unique key in your workflow's durable storage. Before the extraction POST, create a submission record atomically with that key and proceed only if your run created it. Save the FoliGrid document ID as soon as you get it. If another run finds the record, use the saved ID or route the unresolved record to reconciliation. Keep a separate unique record at your downstream destination if it can also receive duplicate events.

Use the same stable reference in the optional `externalId` field for correlation. Reusing `externalId` can create another document and consume credits. A timeout can leave the outcome uncertain even with retries turned off. Keep the original record and check the existing document or reconcile in the Inbox before deciding whether to submit again.

[Support](mailto:support@foligrid.com)
