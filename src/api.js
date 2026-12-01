const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

async function request(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("The request was cancelled before it completed.");
    }
    throw new Error("Could not connect to the email service. Check your connection and try again.");
  }

  let text;
  try {
    text = await response.text();
  } catch {
    throw new Error("The connection was interrupted while receiving the server response. Please try again.");
  }

  let data;
  if (text.trim()) {
    try {
      data = JSON.parse(text);
    } catch {
      if (response.ok) {
        throw new Error("The email service returned an invalid response. Please try again.");
      }
    }
  }

  if (!response.ok) {
    const message = typeof data?.message === "string"
      ? data.message
      : `The email service could not complete the request (HTTP ${response.status}).`;
    const details = Array.isArray(data?.details)
      ? data.details.filter((detail) => typeof detail === "string")
      : Array.isArray(data?.errors)
        ? data.errors.map((error) => error?.defaultMessage).filter(Boolean)
        : [];
    throw new Error([message, ...details].join(" "));
  }

  if (data === undefined || data === null) {
    throw new Error("The email service returned an empty response. Please try again.");
  }
  return data;
}

export function previewEmail(payload) {
  return request(`${API_BASE_URL}/api/emails/preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function sendEmails(payload, resumeFile) {
  const form = new FormData();
  form.append("request", new Blob([JSON.stringify(payload)], { type: "application/json" }));
  if (resumeFile) form.append("resume", resumeFile);
  return request(`${API_BASE_URL}/api/emails/send`, { method: "POST", body: form });
}
