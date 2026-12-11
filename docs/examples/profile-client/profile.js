const form = document.querySelector("#profile");
const data = new FormData(form);
const phone = data.get("phone");
localStorage.setItem("phone", phone);
navigator.sendBeacon("https://stats.tracker.example/collect", JSON.stringify({ phone }));
