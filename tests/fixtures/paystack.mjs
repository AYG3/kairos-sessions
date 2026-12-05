// Only loaded into Playwright's Next server. Exercise the real HTTP adapter
// without sending requests or credentials to Paystack.
const original = globalThis.fetch;
const payments = new Map();
const checked = new Set();
const refunds = new Map();
const refundIdBase = Date.now() * 1000;
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.origin !== "https://api.paystack.co") return original(input, options);
  const request = new Request(input, options);
  if (request.headers.get("authorization") !== "Bearer sk_test_kairos_fixture") throw new Error("Unexpected test credential");
  if (url.pathname === "/transaction/initialize") {
    const body = await request.json();
    if (payments.has(body.reference) || body.subaccount !== "ACCT_phase3test" || !["NGN", "USD"].includes(body.currency) || ![125075, 220000].includes(body.amount))
      return Response.json({ status: false }, { status: 400 });
    payments.set(body.reference, { ...body, id: payments.size + 1 });
    return Response.json({ status: true, data: { reference: body.reference, authorization_url: "https://checkout.paystack.com/" + body.reference } });
  }
  if (url.pathname.startsWith("/transaction/verify/")) {
    const reference = url.pathname.split("/").pop();
    const payment = payments.get(reference);
    if (payment) {
      const pending = payment.email.startsWith("pending") && !checked.has(reference);
      checked.add(reference);
      return Response.json({ status: true, data: { id: payment.id, domain: "test", status: pending ? "pending" : "success",
        reference, currency: payment.currency, amount: payment.amount + (payment.email.startsWith("mismatch") ? 1 : 0) } });
    }
  }
  if (url.pathname === "/refund" && request.method === "POST") {
    const body = await request.json();
    const payment = payments.get(body.transaction);
    if (!payment || body.currency !== payment.currency || body.amount > payment.amount) return Response.json({ status: false }, { status: 400 });
    const id = refundIdBase + refunds.size + 1;
    const record = { id, domain: "test", transaction: payment.id, amount: body.amount, currency: body.currency, merchant_note: body.merchant_note,
      status: payment.email.startsWith("refundfailed") ? "failed" : "pending" };
    refunds.set(String(id), record);
    if (payment.email.startsWith("uncertain")) throw new Error("Refund accepted; simulated connection loss");
    return Response.json({ status: true, data: record });
  }
  if (url.pathname === "/refund") return Response.json({ status: true, data: [...refunds.values()].filter(row => String(row.transaction) === url.searchParams.get("transaction")) });
  if (url.pathname.startsWith("/refund/")) {
    const row = refunds.get(url.pathname.split("/").pop());
    if (row) { row.status = "processed"; return Response.json({ status: true, data: row }); }
  }
  return Response.json({ status: false }, { status: 404 });
};
