# FoliGrid for Make

Start with the [invoice review blueprint](templates/) to see how one of two invoices goes to review. It uses standard Make modules with sample data and requires no FoliGrid credentials.

## Custom app manifests

Use these JSON manifests as references when creating a custom app in Make. They define one API key connection, six modules, a parser list RPC, and two instant webhooks.

| Step | API key permission |
| --- | --- |
| Connect an account and list parsers | `parsers:read` |
| Extract Document | `extract` or `documents:write` |
| Get Document and Find Document | `documents:read` |
| Subscribe and unsubscribe from instant triggers | `hooks:write` |
| Make an API Call | The permission for the chosen endpoint |

**Extract Document** returns `id` for a completed extraction and `documentId` for a queued one. Pass the returned ID to **Get Document**. Add a delay and an attempt limit while the document is queued or processing. **Find Document** searches by invoice number, parser, or status and follows cursor pagination. **Make an API Call** accepts a relative path under the FoliGrid API's `/v1/` prefix.

**Watch Ready Documents** subscribes to `document.ready` for parsers with **Auto-export verified documents** enabled. **Watch Documents Needing Review** subscribes to `document.needs_review` with either setting. A duplicate delivery can be identified by `deliveryId`.

Run the local manifest tests from this directory with `node --test test/*.test.cjs`. Test the app configuration and scenario history in Make with sample data before enabling a workflow for business documents.

- [Make custom app documentation](https://developers.make.com/custom-apps-documentation)
- [FoliGrid API reference](https://foligrid.com/docs/api)
