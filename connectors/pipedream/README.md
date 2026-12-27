# FoliGrid for Pipedream Connect

Use FoliGrid actions to extract invoice and purchase order data, check the totals, and route documents to a review queue, spreadsheet, or ERP.

These components are available as source code for private use. A public marketplace listing requires FoliGrid app registration and Pipedream review. The actions use Pipedream Connect, which remains available after the deprecation of Pipedream Workflows and String. [Pipedream platform status](https://pipedream.com/docs/workflows)

## Actions

| Action | What it does | FoliGrid API scope |
| --- | --- | --- |
| Extract Document | Sends a public or pre-signed HTTPS PDF, PNG, JPEG, WebP, or TIFF URL to an active parser. Returns the document ID and routing metadata for both immediate and queued extractions. | `extract` or `documents:write` |
| Get Document by ID | Reads a document by ID and returns its routing metadata. Enable **Include Extracted Data** to also return supported invoice and purchase order headers and line items. | `documents:read` |

Create an organization API key under **Integrations → API Keys** in FoliGrid. Grant the scopes for the actions you use. Both actions send authenticated requests to `https://api.foligrid.com` and block redirects. FoliGrid fetches the source file from the URL, which needs to be accessible to its servers when the action runs. [FoliGrid API reference](https://foligrid.com/docs/api)

## Try the actions privately

You'll need a Pipedream Connect project and a workspace with custom tools enabled. Pipedream currently offers custom tools on its Business plan. Authenticate the Pipedream CLI to that workspace, then run these commands from this directory. They register the actions in your workspace's Connect development environment. [Pipedream action quickstart](https://pipedream.com/docs/components/contributing/actions-quickstart) · [Pipedream custom tools](https://pipedream.com/docs/connect/components/custom-tools)

```bash
pd publish actions/extract-document/extract-document.mjs --connect-environment development
pd publish actions/get-document/get-document.mjs --connect-environment development
```

The example below is for a single test organization. In your backend, install `@pipedream/sdk`. Set `PIPEDREAM_PROJECT_ID`, `PIPEDREAM_CLIENT_ID`, `PIPEDREAM_CLIENT_SECRET`, and `FOLIGRID_API_KEY` from your server's secret store. Derive `externalUserId` from the authenticated session. For multiple organizations, check the caller’s access and look up a separate FoliGrid key for each organization on the server. A Pipedream user ID alone cannot restrict an organization-wide FoliGrid key. Keep pre-signed URLs and keys out of source code, logs, and client-side requests. Both fields use secret props. [Running actions with the Connect SDK](https://pipedream.com/docs/connect/components/actions) · [Pipedream secret props](https://pipedream.com/docs/components/contributing/api#user-input-props)

```js
import { PipedreamClient } from "@pipedream/sdk";

const client = new PipedreamClient({
  projectId: process.env.PIPEDREAM_PROJECT_ID,
  clientId: process.env.PIPEDREAM_CLIENT_ID,
  clientSecret: process.env.PIPEDREAM_CLIENT_SECRET,
  projectEnvironment: "development",
});

async function runFoliGridAction(action, externalUserId, props) {
  const response = await client.actions.run({
    id: `~/foligrid-${action}`,
    externalUserId,
    configuredProps: { ...props, apiKey: process.env.FOLIGRID_API_KEY },
  });
  if (!response.ret) throw new Error("FoliGrid action did not return a result.");
  return response.ret;
}

export function submitInvoice(externalUserId, parserId, fileUrl) {
  return runFoliGridAction("extract-document", externalUserId, { parserId, fileUrl, sync: false });
}

export function readInvoice(externalUserId, documentId, includeExtractedData = false) {
  return runFoliGridAction("get-document", externalUserId, { documentId, includeExtractedData });
}
```

`sync: false` requests background processing. Omit `sync` to let FoliGrid choose. The submit action accepts an optional `filename` and `externalId`. Use `externalId` to match the document in your source system. Repeating a submission can create a new document. If a submission times out, check for an existing document in FoliGrid before submitting again.

You can also call `submitExtraction` and `getDocument` directly from `foligrid.mjs` in a Node.js backend. Both functions accept the same properties as the Connect actions and call the FoliGrid API directly.

## Route and deliver a document

Branch on `route` from either action. Keep `documentId` from extraction and pass it to Get Document by ID.

| `route` | When it applies | Next step |
| --- | --- | --- |
| `await_result` | Queued or processing. | Schedule a bounded number of lookups with delays using Get Document by ID. |
| `ready_for_delivery` | The status is `ready`, `mathStatus` is `verified`, and the API returned an empty validation flag list. | Opt in to extracted data and confirm the required fields are present. Use `documentId` as the record identifier in your destination. |
| `manual_review` | FoliGrid requested review, raised a flag, or returned a `ready` document without confirmed arithmetic checks. | Send the document ID and validation details to a reviewer. |
| `stop` | Extraction failed or FoliGrid rejected a duplicate. | Stop the delivery and use `errorCode` when present to investigate. |

Both actions return `documentId`, `status`, `route`, `mathStatus`, `mathDiff`, recognized `flags`, and a recognized `errorCode` when present. An HTTP 202 from submission returns the pending route. An HTTP 422 with a preflight failure document returns the stop route. Other HTTP failures produce a brief error.

Get Document by ID can also return `extractedData.headers` and `extractedData.lineItems` for a `ready` or `needs_review` document. Headers use FoliGrid field keys such as `vendor_name`, `invoice_number`, `po_number`, `currency`, and `grand_total`. Line items can include `sku`, `description`, `qty`, `unit_price`, `line_total`, `tax_rate`, and `tax_amount`. The optional output is limited to supported accounts payable fields. Free-text values containing links or FoliGrid keys are omitted. Missing values can be absent. When the output is enabled but extraction data is unavailable, `extractedData` is `null`.

**Include Extracted Data** is off by default. When enabled, the returned fields can appear in your runner's execution history and downstream steps. Use destinations authorized for the data and write text as literal cell values in spreadsheets.

## Public marketplace submission

Request a FoliGrid app in the Pipedream Registry. Ask for managed API-key authentication using a Bearer header. A connection test against `GET /v1/parsers` would also require `parsers:read`. After Pipedream assigns the app slug and auth field, replace the private `apiKey` input in the registry actions with the registered `app` prop. Pass its `$auth` value to the existing request functions. Place the actions and their shared helper under `components/<slug>/` in the registry fork, use the assigned slug in the component keys, and submit the changes for review. [Pipedream Registry contribution guide](https://pipedream.com/docs/components/contributing) · [Pipedream app props](https://pipedream.com/docs/components/contributing/api#app-props)

## Local tests

Run the component tests in Node.js 22 from this directory. The tests use synthetic responses and a loopback server for the redirect check.

```bash
node --test test/*.test.mjs
```
