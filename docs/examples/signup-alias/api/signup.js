import { saveMember } from "../repo.js";
import { notify } from "../notify.js";
export async function POST(req) {
  const p = await req.json();
  const who = { hp: p.contact, nick: p.nick, bio: p.intro };
  await saveMember(who);
  await notify(who.hp);
  // await fetch("https://old-crm.example/push", { body: JSON.stringify(who) });
  await fetch("/api/internal/audit", { method: "POST" });
  return Response.json({ ok: true });
}
