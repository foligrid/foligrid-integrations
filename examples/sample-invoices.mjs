export const samples = new Map([
  ["balanced", "invoice-balanced.pdf"],
  ["discrepancy", "invoice-discrepancy.pdf"],
]);

const documentPath = "/v1/documents/";

function demoDocument(sample) {
  const balanced = sample === "balanced";
  const status = balanced ? "ready" : "needs_review";
  const invoiceNumber = balanced ? "INV-0418" : "INV-0419";
  const printedTotal = balanced ? 277 : 289;
  return {
    id: `doc_demo_${sample}`,
    orgId: "org_demo",
    parserId: "prs_demo",
    source: "api",
    status,
    pageCount: 1,
    creditsCharged: 1,
    freeReparsesUsed24h: 0,
    validation: {
      mathPassed: balanced,
      mathStatus: balanced ? "verified" : "failed",
      mathDiff: balanced ? 0 : 12,
      minConfidence: 0.99,
      flags: balanced ? [] : ["MATH_MISMATCH"],
    },
    extractedSummary: {
      vendor_name: "Northstar Supply",
      invoice_number: invoiceNumber,
      invoice_date: "2026-12-18",
      due_date: "2027-01-17",
      po_number: "PO-2308",
      currency: "USD",
      subtotal: 250,
      tax_amount: 20,
      tax_treatment: "exclusive",
      shipping: 12,
      discount: 5,
      grand_total: printedTotal,
      line_items: [
        { sku: "BX-80", description: "Shipping boxes", qty: 80, unit_price: 1.5, line_total: 120 },
        { sku: "WR-06", description: "Stretch wrap rolls", qty: 6, unit_price: 15, line_total: 90 },
        { sku: "TP-10", description: "Packing tape", qty: 10, unit_price: 4, line_total: 40 },
      ],
    },
    createdAt: "2026-12-18T12:00:00Z",
    updatedAt: "2026-12-18T12:00:02Z",
  };
}

export function createDemoFetch() {
  const jobs = new Map();

  return async (url, { method, body }) => {
    if (method === "POST" && url.pathname === "/v1/parsers/prs_demo/extract" && url.search === "?sync=false") {
      const { fileUrl, filename } = JSON.parse(body);
      for (const [sample, expectedFilename] of samples) {
        if (filename !== expectedFilename || fileUrl !== `https://foligrid.com/samples/${filename}`) continue;
        const document = demoDocument(sample);
        jobs.set(document.id, { document, polled: false });
        return Response.json({
          documentId: document.id,
          status: "queued",
          pollUrl: `${url.origin}${documentPath}${document.id}`,
        }, { status: 202 });
      }
    }

    if (method === "GET" && url.pathname.startsWith(documentPath)) {
      const job = jobs.get(url.pathname.slice(documentPath.length));
      if (job?.polled) return Response.json(job.document);
      if (job) {
        job.polled = true;
        const { extractedSummary, ...metadata } = job.document;
        return Response.json({
          ...metadata,
          status: "processing",
          creditsCharged: 0,
          validation: { mathPassed: false, mathStatus: "insufficient_data", mathDiff: 0, minConfidence: 0, flags: [] },
        });
      }
    }

    return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
  };
}
