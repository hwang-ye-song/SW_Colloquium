const SMS = "https://api.sms-vendor.example/v2/send";
export async function notify(to) {
  await fetch(SMS, { method: "POST", body: JSON.stringify({ to, text: "가입 완료" }) });
}
