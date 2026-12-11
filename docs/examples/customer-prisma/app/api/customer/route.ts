import { prisma } from "@/lib/prisma";
export async function POST(req: Request) {
  const body = await req.json();
  await prisma.customer.create({ data: { loginPw: body.pw, shipTo: body.addr } });
  return Response.json({ ok: true });
}
