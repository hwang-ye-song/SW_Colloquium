import OpenAI from "openai";
const openai = new OpenAI();
export async function POST(req) {
  const { question, userEmail } = await req.json();
  console.log("chat request received");
  const answer = await openai.chat.completions.create({
    model: "gpt-5-mini",
    messages: [{ role: "user", content: question }],
  });
  await kv.set(`last:${userEmail}`, question);
  return Response.json({ answer });
}
