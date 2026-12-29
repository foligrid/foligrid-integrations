# FoliGrid for n8n

Use the FoliGrid node to extract structured data from a PDF or image and retrieve the resulting document in n8n. The preview of `@foligrid/n8n-nodes-foligrid` is available for local testing from a tarball.

## Try a workflow with built-in nodes

[Import the sample invoice workflow](templates/) to see how a matching total and a $12 discrepancy take different routes. It runs with standard n8n nodes, a test parser, and an HTTP Header Auth credential. Live runs can consume FoliGrid credits. For a demo without an API key, run the [offline example](../../examples/).

## Install the local package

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

## Example workflow

Connect a **Manual Trigger** to **Extract Document** with a parser ID and a test file URL. Connect it to **Wait**, then to **Get Document**. For a queued result, map the **Document ID** field to `{{ $('Extract Document').item.json.documentId }}`, using the actual name of your extraction step. Use an **If** node to send `ready` results to your next step and to route `needs_review` documents for manual review.

See the [FoliGrid API documentation](https://foligrid.com/docs/api) for request and response fields.

For support, contact [support@foligrid.com](mailto:support@foligrid.com).
