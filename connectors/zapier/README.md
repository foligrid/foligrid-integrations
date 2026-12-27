# FoliGrid for Zapier

This Zapier CLI project connects to the FoliGrid REST API. Create an organization API key under **Integrations → API Keys** and grant the permissions for the steps you use.

| Step | API key permission |
| --- | --- |
| Connect an account | `parsers:read` |
| Extract Document | `extract` or `documents:write` |
| Find Document and trigger previews | `documents:read` |
| Subscribe and unsubscribe from triggers | `hooks:write` |

In **Extract Document**, leave **Wait for Synchronous Result** blank to use the API default. Choose **No** to request queued processing or **Yes** to wait for a synchronous response. The action returns a `documentId` in both modes. Map it to **Document ID** in **Find Document**. If the document is queued or processing, wait before querying again. With **Document ID** blank, **Find Document** searches the first page, up to ten results, by invoice number, parser, or status.

**Document Ready** subscribes to `document.ready`. Enable **Auto-export verified documents** on the parser to receive this event. **Document Needs Review** subscribes to `document.needs_review` and works with either setting. Use `validation.mathStatus` to check whether the API verified the amounts.

## Selecting a parser and handling data

The Parser field loads active parser names from the connected account. Select a name or map an existing parser ID. Map the extraction result directly into Document ID to avoid browsing unrelated documents. The connection test returns only the result of the check.

The connector keeps response bodies out of Zapier’s HTTP logs. Request paths and query parameters may include document identifiers or invoice numbers. Step outputs can contain extracted data in Zap history. Test with fictional documents and check your workspace history and retention settings before using business data.

## Test locally

From this directory, use Node.js 22 or newer.

```sh
npm ci
npm test
npm run test:platform
```

The platform tests run Zapier Core with mocked HTTP requests. See the [Zapier Platform CLI guide](https://docs.zapier.com/integrations/build-cli/overview) and [FoliGrid API reference](https://foligrid.com/docs/api).
