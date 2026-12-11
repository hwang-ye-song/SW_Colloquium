const theme = localStorage.getItem("theme") || "light";
localStorage.setItem("theme", theme);
const res = await fetch("https://api.weather.example/today?city=seoul");
document.title = (await res.json()).summary;
