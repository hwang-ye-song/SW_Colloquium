export async function POST(request) {
  const form = await request.formData();
  const order = { receiver: form.get("receiver"), addr: form.get("addr1"), card: form.get("cardNo") };
  await fetch("https://pay.gateway.example/charge", { method: "POST", body: JSON.stringify({ number: order.card }) });
  await db.orders.insertOne({ receiver: order.receiver, addr: order.addr });
  return Response.json({ ok: true });
}
