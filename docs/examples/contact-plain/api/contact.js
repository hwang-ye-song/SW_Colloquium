export default async function handler(req, res) {
  const { name, email, message } = req.body;
  await db.inquiries.insert({ name, email, message });
  await fetch("https://hooks.chat.example/notify", { method: "POST", body: JSON.stringify({ text: "새 문의가 도착했습니다" }) });
  res.status(200).end();
}
