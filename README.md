# FoliGrid Integrations & OpenAPI 3.1

Official public integration artifacts for **[FoliGrid](https://foligrid.com)** — zero-template AI Accounts Payable invoice, purchase order, receipt, bill of lading, and `.eml` extraction with deterministic `±$0.02` math cross-footing, Visual Click-to-Verify, Schema Lock, and strict Zero Data Retention.

## Contents

- [`openapi/openapi.json`](./openapi/openapi.json) & [`openapi/v1.yaml`](./openapi/v1.yaml) — OpenAPI 3.1 specification for FoliGrid REST API v1 (`https://api.foligrid.com`)
- [`connectors/zapier/`](./connectors/zapier/) — Zapier Platform connector (REST Hooks for `document.verified` and `document.needs_review`, Extract action, Find Document search)
- [`connectors/make/`](./connectors/make/) — Make (Integromat) app manifests aligned with REST API v1
- [`SKILL.md`](./SKILL.md) — Concise integration guide for AI coding & automation agents
- [`llms.txt`](./llms.txt) — Canonical LLM discovery index

## Official Documentation & Links

- Website: https://foligrid.com
- REST API v1 Reference: https://foligrid.com/docs/api
- OpenAPI JSON (live): https://foligrid.com/openapi.json
- Security & Zero Data Retention: https://foligrid.com/security
- Integrations Hub: https://foligrid.com/connect
- Support: support@foligrid.com

## License

MIT — see [`LICENSE`](./LICENSE).
