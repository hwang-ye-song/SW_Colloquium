export async function saveMember(m) {
  await sql`insert into members (hp, nick, bio) values (${m.hp}, ${m.nick}, ${m.bio})`;
}
