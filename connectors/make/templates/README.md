# Review invoice discrepancies in Make

[Download the example blueprint](invoice-review.blueprint.json) and open a new, empty Make editor. Choose **Import blueprint**, select the JSON file and leave scheduling off. [Import instructions](https://help.make.com/blueprints)

The example uses Make’s built-in **Parse JSON** and **Compose a string** modules. It contains two fictional FoliGrid results and makes no API calls. You can run it without a FoliGrid key. Executions use Make credits. The private template test used two credits on Make’s free plan.

## Check the result

1. Select **Run once**. Make may warn that nothing consumes the last module’s output. This is intentional. Choose **Run anyway** to inspect the result without sending it elsewhere.
2. Open the first output bubble. The two invoices have the same line items and adjustments. They add up to USD 277. [Compare the source PDFs](https://foligrid.com/tools/invoice-pdf-to-excel).
3. Open the second output bubble. The filter passes only documents whose status is `needs_review`. INV-0418 balances and stops at the filter. You should see one summary.

```text
Review invoice INV-0419
Printed total: USD 289
Math check: failed
Difference: USD 12
Document: doc_demo_discrepancy
```

Other validation issues can also lead to `needs_review`. Check `validation.mathStatus` and `validation.flags` before drawing a conclusion about a difference. The example never posts a bill or approves a document.

## Adapt it to an authorized workspace

Replace the static input with an individual document from the [FoliGrid API](https://foligrid.com/docs/api), or map the `documents` array from a list response into Parse JSON as a JSON string. Keep the original field names. Review any downstream mappings after replacing modules.

For a read-only queue snapshot, use Make’s [HTTP module](https://apps.make.com/http) to request `GET https://api.foligrid.com/v1/documents?status=needs_review&limit=25`. Store a `documents:read` key in an API key connection scoped to `https://api.foligrid.com`. Use the `Authorization` header with the value `Bearer` followed by one space and the key. Turn off redirects. Keep credentials out of the blueprint and protect execution history before handling business records.

The snapshot includes at most 25 documents. For additional pages, use `nextCursor` as the next request’s `cursor` parameter. Set a page limit and stop when the cursor is empty. For recurring work, deduplicate notifications using the document ID. When using webhooks, check the signature and deduplicate deliveries by `deliveryId` as well.
