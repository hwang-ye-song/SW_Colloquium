const { email, journal } = await request.json();
await db.from('diary').insert({ email, journal });
