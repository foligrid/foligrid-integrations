# FoliGrid for n8n

FoliGrid is a verified community node for n8n Cloud and self-hosted n8n. Use **Extract Document** to submit a PDF or image and **Get Document** to retrieve its status and line items. The package is available on [npm](https://www.npmjs.com/package/@foligrid/n8n-nodes-foligrid).

## Install on n8n Cloud

An instance owner or admin can search for **FoliGrid** in the canvas node picker. Select the verified community node and install it. If it is missing, check whether verified community nodes are enabled for your instance. [n8n installation instructions](https://docs.n8n.io/integrations/community-nodes/installation/verified-install/)

## Try a workflow

- [Send checked invoice lines to Google Sheets or download a CSV](https://github.com/foligrid/foligrid-integrations/blob/main/connectors/n8n/templates/WORKFLOW-GUIDE.md). Both workflows let you look up an existing document without spending more extraction credits.
- [Import the sample invoice workflow with built-in nodes](https://github.com/foligrid/foligrid-integrations/tree/main/connectors/n8n/templates) to see how a matching total and a $12 discrepancy take different routes. Live extractions can use FoliGrid credits. For a demo without an API key, run the [offline example](https://github.com/foligrid/foligrid-integrations/tree/main/examples).

## Install from npm

On a self-hosted instance with community packages enabled, open **Settings → Community nodes → Install**. Enter `@foligrid/n8n-nodes-foligrid`, review the package details, and install it. Add **FoliGrid** to a workflow or connect **FoliGrid Tool** to an AI Agent.

## Build the local package

Build the tarball from this directory.

```sh
npm ci --ignore-scripts --legacy-peer-deps
npm pack
```

On a self-hosted test instance with community packages enabled, install the resulting tarball with npm in the instance's `.n8n/nodes` directory and restart n8n. The community package loader registers `@foligrid/n8n-nodes-foligrid.foliGrid` and associates the restricted credential with that node.

If you used the earlier unscoped preview, export your workflow and replace the node type `n8n-nodes-foligrid.foliGrid` with `@foligrid/n8n-nodes-foligrid.foliGrid`. Import the updated workflow and check your credential before running it. The sample workflow above uses built-in nodes and needs no changes.

To validate the built node locally, run `npm test` and `npm run lint` from this directory.

## Credentials

Create an organization API key under **Integrations → API Keys** in FoliGrid. The credential check needs `parsers:read`. Grant `extract` for submissions and `documents:read` for result queries. Store the key in an n8n **FoliGrid API** credential and select that credential in the node.

## Extract a document

Choose **Extract Document**. Enter your **Parser ID** and a **File URL** on HTTPS that FoliGrid can access. **Options** lets you set a filename or external reference ID and request an immediate result.

The output is the FoliGrid API response. A queued job returns a `documentId` and `status`. An immediate result includes the document's `id` and `status`. When the document fails preflight validation, the output includes its `failed_preflight` status and the validation details from FoliGrid.

## Get a document

Choose **Get Document** and use the ID returned by Extract Document, for example `{{ $json.documentId ?? $json.id }}`. If the status is `queued` or `processing`, use n8n's **Wait** node before querying again. Limit the number of attempts and handle `ready`, `needs_review`, `rejected_duplicate`, `failed_preflight`, and `failed` as terminal statuses.

## Get a document with an AI Agent

Connect **FoliGrid Tool** to the **Tool** input of an **AI Agent**. Select a FoliGrid API credential with `documents:read` for lookups and `parsers:read` for the credential check. Set **Document ID** to a specific document or map it from a trusted workflow step. Only let the model choose an ID if it may access any document the credential can read.

The tool returns the document’s current status and available results to the agent. Make sure your model provider may receive this data. Use **Extract Document** in a regular workflow step to submit a file.

## Example workflow

Connect a **Manual Trigger** to **Extract Document** with a parser ID and a test file URL. Connect it to **Wait**, then to **Get Document**. For a queued result, map the **Document ID** field to `{{ $('Extract Document').item.json.documentId }}`, using the actual name of your extraction step. Use an **If** node to send `ready` results to your next step and to route `needs_review` documents for manual review.

See the [FoliGrid API documentation](https://foligrid.com/docs/api) for request and response fields.

For support, contact [support@foligrid.com](mailto:support@foligrid.com).
