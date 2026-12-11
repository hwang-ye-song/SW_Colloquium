from flask import Flask, request
import requests
app = Flask(__name__)

@app.post("/reserve")
def reserve():
    who = request.form["guest_name"]
    when = request.form["birth"]
    cur.execute("INSERT INTO reservations (guest_name, birth) VALUES (%s, %s)", (who, when))
    requests.post("https://mail.sender.example/v1/send", json={"to": request.form["mail"], "body": "예약 완료"})
    return "ok"
