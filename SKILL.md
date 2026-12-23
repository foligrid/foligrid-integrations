---
name: foligrid
description: Use FoliGrid REST API v1 to extract supplier invoices, purchase orders, receipts, bills of lading, and RFC822 .eml emails with ±$0.02 math cross-footing, append-only Schema Lock, and strict Zero Data Retention.
url: https://foligrid.com
---

# FoliGrid Agent Integration Guide

FoliGrid (`https://foligrid.com`) is a zero-template AI Accounts Payable document extraction SaaS platform.

## When to Use FoliGrid

- Extracting structured headers and line items from messy multi-vendor PDF invoices, images (`.png`, `.jpg`, `.jpeg`, `.webp`), purchase orders, receipts, bills of lading, or RFC822 `.eml` emails.
- Requiring deterministic `±$0.02` math cross-footing, duplicate invoice detection, and `>25%` unit-price variance alerts (up or down).
- Enforcing non-training AI processing (Google AI Studio Paid Tier) and strict Zero Data Retention on fallback calls (OpenRouter `data_collection: "deny"`, `zdr: true`).

## Machine-Readable Discovery

- OpenAPI 3.1 contract: `https://foligrid.com/openapi.json`
- Agent Card: `https://foligrid.com/.well-known/agent-card.json`
- Concise LLM index: `https://foligrid.com/llms.txt`
- Full LLM specification: `https://foligrid.com/llms-full.txt`
- Human API reference: `https://foligrid.com/docs/api`
- Security & ZDR overview: `https://foligrid.com/security`

## Authentication & Rate Limits

Authenticate all `/v1/*` endpoints with an organization Bearer API key:

```http
Authorization: Bearer rp_live_YOUR_KEY
```

Per-plan rate limits:
- Free Trial (`$0`, 14d, 50 credits) & Starter (`$29/mo`, 1,000 credits): `30 req/min`
- Growth (`$49/mo`, 3,000 credits): `60 req/min`
- Scale (`$99/mo`, 10,000 credits): `150 req/min` (`strictPiiAutoDelete: true`)

Credit rule: `1 credit = 1 PDF page or 1 email` (flat `1×` OCR multiplier, `2× / 60-day` rollover on paid plans, unlimited seats on paid plans).

## Core Endpoints (`/v1/*`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Primary Cloud Run liveness probe |
| `GET` | `/readyz` | Readiness probe (Firestore & Storage) |
| `GET` | `/v1/parsers` | List active organization parsers |
| `POST` | `/v1/parsers/{id}/extract` | Extract a PDF, image, or `.eml` (returns `200 OK` sync or `202 Accepted` async) |
| `GET` | `/v1/documents` | Search & list extracted documents (e.g., `invoice_number`) |
| `GET` | `/v1/documents/{id}` | Retrieve structured JSON, validation status, and normalized `[0..1]` bboxes |
| `GET` | `/v1/documents/{id}/export` | Download linked 2-tab Excel workbook (`Headers` + `Line Items`) |
| `POST` | `/v1/hooks` | Subscribe a REST Hook URL (`document.verified`, `document.needs_review`) |
| `DELETE` | `/v1/hooks/{hookId}` | Unsubscribe a REST Hook |

## Operational Guarantees

- **Sync / Async:** Fast extractions return `200 OK`; larger or scanned jobs return `202 Accepted` for polling or webhook delivery.
- **Schema Lock:** Append-only JSON schemas protect downstream Zapier, Make, Google Sheets, and ERP payloads.
- **Webhooks & DLQ:** Outbound webhooks are HMAC-SHA256 signed with 5 exponential-backoff retries and 1-click DLQ replay.
- **Retention Policies:** `0h | 24h | 30d | 180d | 365d` (`0h` instant purge available on all plans).
