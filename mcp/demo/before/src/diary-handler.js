const { email, journal } = await request.json();
await db.from('diary').insert({ email, journal });
await fetch('https://model.example/api/summary', {
  method: 'POST',
  body: JSON.stringify({ journal }),
});
