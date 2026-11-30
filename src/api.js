const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

async function handle(res) {
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      msg = data.message || data.error || msg;
      if (data.errors?.length) msg += ": " + data.errors.map((e) => e.defaultMessage).join(", ");
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return res.json();
}

export function previewEmail(payload) {
  return fetch(`${API_BASE_URL}/api/emails/preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then(handle);
}

export function sendEmails(payload, resumeFile) {
  const form = new FormData();
  form.append("request", new Blob([JSON.stringify(payload)], { type: "application/json" }));
  if (resumeFile) form.append("resume", resumeFile);
  return fetch(`${API_BASE_URL}/api/emails/send`, { method: "POST", body: form }).then(handle);
}
