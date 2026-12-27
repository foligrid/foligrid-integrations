---
name: foligrid
description: Use FoliGrid REST API v1 to extract supplier invoices, purchase orders, receipts, and bills of lading from PDFs and images (or forward .eml emails via *@in.foligrid.com) with ±$0.02 math cross-footing, append-only Schema Lock, and configurable source retention.
url: https://foligrid.com
---

# FoliGrid Agent Integration Guide

FoliGrid (`https://foligrid.com`) is a zero-template AI Accounts Payable document extraction SaaS platform.

## When to Use FoliGrid

- Extracting structured headers and line items from messy multi-vendor PDF invoices, images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.tiff`), purchase orders, receipts, and bills of lading via REST API v1—or forwarding RFC822 `.eml` emails to `*@in.foligrid.com`.
- Requiring deterministic `±$0.02` math cross-footing, duplicate invoice detection, and `>25%` unit-price variance alerts (up or down).
- Checking provider policies before sending documents. FoliGrid uses Google Gemini and requests `data_collection: "deny"` and `zdr: true` when routing through OpenRouter. Extracted results and source files have separate lifetimes. See the [privacy policy](https://foligrid.com/privacy).

## Machine-Readable Discovery

- OpenAPI 3.1 contract: `https://foligrid.com/openapi.json`
- Agent Card: `https://foligrid.com/.well-known/agent-card.json`
- Concise LLM index: `https://foligrid.com/llms.txt`
- Full LLM specification: `https://foligrid.com/llms-full.txt`
- Human API reference: `https://foligrid.com/docs/api`
- Security and retention overview: `https://foligrid.com/security`

## Authentication & Rate Limits

Base URL: `https://api.foligrid.com`

Authenticate all `/v1/*` endpoints with an organization Bearer API key:

```http
Authorization: Bearer rp_live_YOUR_KEY
```

Per-plan rate limits:
- Free Trial (`$0`, 14d, 50 credits) & Starter (`$29/mo`, 1,000 credits): `30 req/min`
- Growth (`$49/mo`, 3,000 credits): `60 req/min`
- Scale (`$99/mo`, 10,000 credits): `150 req/min`

Credit rule: `1 credit = 1 PDF page or 1 email` (flat `1×` OCR multiplier, `2× / 60-day` rollover on paid plans, unlimited seats on paid plans).

## Core Endpoints (`/v1/*`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Primary Cloud Run liveness probe |
| `GET` | `/readyz` | Readiness probe (Firestore & Storage) |
| `GET` | `/v1/parsers` | List active organization parsers |
| `POST` | `/v1/parsers/{id}/extract` | Extract a PDF or image (HTTP 200 for a completed document or 202 for a queued job). Forward email to your parser address (`*@in.foligrid.com`) |
| `GET` | `/v1/documents` | Search & list extracted documents (e.g., `invoice_number`) |
| `GET` | `/v1/documents/{id}` | Retrieve structured JSON, validation status, and normalized `[0..1]` bboxes |
| `GET` | `/v1/documents/{id}/export` | Download structured JSON (default), linked 2-tab Excel (`?format=xlsx`), or CSV (`?format=csv`) |
| `POST` | `/v1/hooks` | Subscribe a REST Hook URL (`document.ready`, `document.needs_review`) |
| `DELETE` | `/v1/hooks/{hookId}` | Unsubscribe a REST Hook |

## Processing and delivery

- **Sync / Async:** Handle both `200 OK` with a document and `202 Accepted` with a `pollUrl`. With the worker enabled, images, scanned PDFs and multi-page PDFs normally queue. Request the queue with `?sync=false` or wait synchronously with `?sync=true`. Poll by document ID on the FoliGrid API origin only. Never send the key to a different host or follow a redirect with credentials.
- **Schema Lock:** Append-only JSON schemas protect downstream Zapier, Make, Google Sheets, and ERP payloads.
- **Webhooks & DLQ:** FoliGrid signs webhooks with HMAC-SHA256 and makes up to 5 delivery attempts in total. Deduplicate deliveries by `X-FoliGrid-Idempotency-Key` before replaying failed events.
- **Retention Policies:** `0h | 24h | 30d | 180d | 365d` (`0h` source retention available on all plans).
