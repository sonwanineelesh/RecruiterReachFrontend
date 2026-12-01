import { useEffect, useMemo, useState } from "react";
import { previewEmail, sendEmails } from "./api";

const STORAGE_KEY = "job-mailer-v1";

const COMMON_FIELDS = [
  { key: "senderName", label: "Your name" },
  { key: "currentCompany", label: "Current company" },
  { key: "currentLocation", label: "Current location" },
  { key: "expectedLocation", label: "Expected location" },
  { key: "currentCtc", label: "Current CTC", placeholder: "e.g. 12 LPA" },
  { key: "expectedCtc", label: "Expected CTC", placeholder: "e.g. 18 LPA" },
  { key: "offerInHand", label: "Offer in hand CTC", placeholder: "e.g. 16 LPA" },
];

// Fields that change from one recipient to the next
const ROW_FIELDS = [
  { key: "company", label: "Company applying for" },
  { key: "role", label: "Role" },
  { key: "recruiterName", label: "Recruiter name (optional)" },
];

const PLACEHOLDERS = [...ROW_FIELDS, ...COMMON_FIELDS].map((f) => f.key);

const DEFAULT_TEMPLATE = {
  subject: "Application for {{role}} at {{company}}",
  body: `Hi {{recruiterName}},

I am writing to express my interest in the {{role}} position at {{company}}.

I currently work at {{currentCompany}} and am based in {{currentLocation}}. I am looking to relocate to {{expectedLocation}}.

Current CTC: {{currentCtc}}
Expected CTC: {{expectedCtc}}
Offer in hand: {{offerInHand}}

My resume is attached. I would be glad to discuss how I can contribute to {{company}}.

Thanks and regards,
{{senderName}}
+91-XXXXXXXXXX`,
};

const FIXED_TEMPLATE = {
  subject: "Application for Senior Java Developer",
  body: `Hi team,

I am a Senior Java Developer with the skill set of Java, Spring Boot, Kafka, MySQL, and other related skills.

I am interested in opportunities where I can contribute my experience and skills. Please find my resume attached for your consideration. I would be glad to discuss how I can contribute to your team.

Thanks and regards,
{{senderName}}`,
};

const newId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const emptyRow = () => ({ id: newId(), email: "", company: "", role: "", recruiterName: "" });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
      throw new TypeError("Saved settings have an invalid format.");
    }
    if (
      (saved.template !== undefined &&
        (!saved.template || typeof saved.template.subject !== "string" || typeof saved.template.body !== "string")) ||
      (saved.fixedSubject !== undefined && typeof saved.fixedSubject !== "string") ||
      (saved.common !== undefined && (!saved.common || typeof saved.common !== "object" || Array.isArray(saved.common))) ||
      (saved.rows !== undefined &&
        (!Array.isArray(saved.rows) ||
          saved.rows.some(
            (row) =>
              !row ||
              typeof row !== "object" ||
              ["id", "email", "company", "role", "recruiterName"].some(
                (key) => typeof row[key] !== "string",
              ),
          ))) ||
      (saved.fixedMode !== undefined && typeof saved.fixedMode !== "boolean")
    ) {
      throw new TypeError("Saved settings have an invalid format.");
    }
    return { data: saved, error: "" };
  } catch {
    return {
      data: {},
      error: "Saved settings could not be loaded. They may be unavailable or corrupted.",
    };
  }
}

export default function App() {
  const savedState = useMemo(load, []);
  const saved = savedState.data;
  const [template, setTemplate] = useState(saved.template || DEFAULT_TEMPLATE);
  const [fixedSubject, setFixedSubject] = useState(saved.fixedSubject || FIXED_TEMPLATE.subject);
  const [common, setCommon] = useState(saved.common || {});
  const [senderEmail, setSenderEmail] = useState("");
  const [senderPassword, setSenderPassword] = useState("");
  const [rows, setRows] = useState(saved.rows?.length ? saved.rows : [emptyRow()]);
  const [fixedMode, setFixedMode] = useState(saved.fixedMode || false);
  const [resume, setResume] = useState(null);
  const [pasted, setPasted] = useState("");
  const [preview, setPreview] = useState(null);
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(savedState.error);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ template, fixedSubject, common, rows, fixedMode }));
    } catch {
      setError("Settings could not be saved in this browser. Check that browser storage is available.");
    }
  }, [template, fixedSubject, common, rows, fixedMode]);

  const validRows = rows.filter((r) => EMAIL_RE.test(r.email.trim()));
  const activeTemplate = fixedMode ? { ...FIXED_TEMPLATE, subject: fixedSubject } : template;

  const buildPayload = (includeSenderCredentials = false) => ({
    subject: activeTemplate.subject,
    body: activeTemplate.body,
    fixedTemplate: fixedMode,
    ...(includeSenderCredentials ? { senderEmail, senderPassword } : {}),
    commonFields: fixedMode ? { senderName: common.senderName } : common,
    recipients: validRows.map((r) => ({
      email: r.email.trim(),
      fields: fixedMode
        ? { recruiterName: "team" }
        : { company: r.company, role: r.role, recruiterName: r.recruiterName },
    })),
  });

  const updateRow = (id, key, value) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [key]: value } : r)));

  const removeRow = (id) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : rs));

  const removeAllRows = () => {
    setRows([emptyRow()]);
    setPreview(null);
    setResults(null);
  };

  const addPasted = () => {
    const parsed = pasted
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [email = "", company = "", role = "", recruiterName = ""] = line
          .split(/[,\t]/)
          .map((s) => s.trim());
        return { id: newId(), email, company, role, recruiterName };
      });
    if (!parsed.length) return;
    setRows((rs) => [...rs.filter((r) => r.email || r.company || r.role), ...parsed]);
    setPasted("");
  };

  const insertPlaceholder = (key) => {
    setTemplate((t) => ({ ...t, body: t.body + `{{${key}}}` }));
  };

  const onPreview = async () => {
    setError("");
    setResults(null);
    if (!validRows.length) return setError("Add at least one valid recipient email first.");
    try {
      setBusy(true);
      setPreview(await previewEmail(buildPayload()));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Email preview failed unexpectedly. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const onSend = async () => {
    setError("");
    setPreview(null);
    if (!validRows.length) return setError("Add at least one valid recipient email first.");
    if (Boolean(senderEmail.trim()) !== Boolean(senderPassword.trim())) {
      return setError("Enter both Gmail credentials.");
    }
    if (!window.confirm(`Send ${validRows.length} email(s) now?`)) return;
    setResults(null);
    try {
      setBusy(true);
      setResults(await sendEmails(buildPayload(true), resume));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Email sending failed unexpectedly. Please try again.");
    } finally {
      setSenderPassword("");
      setBusy(false);
    }
  };

  const sentCount = results?.filter((r) => r.success).length ?? 0;

  return (
    <main className="page">
      <header className="top">
        <h1>Job Mailer</h1>
        <p>Write your email once. Each recruiter gets their own version with the right company, role and details.</p>
      </header>

      <section className="panel">
        <h2>Email template</h2>
        <button
          type="button"
          className="mode-toggle"
          aria-pressed={fixedMode}
          onClick={() => setFixedMode((enabled) => !enabled)}
        >
          Fixed email: {fixedMode ? "On" : "Off"}
        </button>
        <p className="hint">
          {fixedMode
            ? "The subject is editable. The message stays fixed, and only the recipient email address can be changed."
            : "Use placeholders in double braces. Click one to add it at the end of the body:"}
        </p>
        {!fixedMode && (
          <div className="chips">
            {PLACEHOLDERS.map((k) => (
              <button key={k} type="button" className="chip" onClick={() => insertPlaceholder(k)}>
                {`{{${k}}}`}
              </button>
            ))}
          </div>
        )}
        <label>
          Subject
          <input
            value={activeTemplate.subject}
            onChange={(e) =>
              fixedMode
                ? setFixedSubject(e.target.value)
                : setTemplate({ ...template, subject: e.target.value })
            }
          />
        </label>
        <label>
          Body
          <textarea
            rows={16}
            value={activeTemplate.body}
            readOnly={fixedMode}
            onChange={(e) => setTemplate({ ...template, body: e.target.value })}
          />
        </label>
        <div className="grid">
          <label>
            Sender Gmail address
            <input
              type="email"
              value={senderEmail}
              placeholder="you@gmail.com"
              onChange={(e) => setSenderEmail(e.target.value)}
            />
          </label>
          <label>
            Gmail App Password
            <input
              type="password"
              value={senderPassword}
              placeholder="16-character app password"
              onChange={(e) => setSenderPassword(e.target.value)}
            />
          </label>
        </div>
        <p className="hint">
          Enter both credentials to use your Gmail account. Create an App Password in your{" "}
          <a href="https://myaccount.google.com/u/5/apppasswords" target="_blank" rel="noreferrer">
            Google Account
          </a>
          . App Passwords require 2-Step Verification.
        </p>
        {fixedMode && (
          <label>
            Your name
            <input
              value={common.senderName || ""}
              placeholder="e.g. Neelesh Sonwani"
              onChange={(e) => setCommon({ ...common, senderName: e.target.value })}
            />
          </label>
        )}
        <label>
          Resume (optional, attached to every mail)
          <input type="file" accept=".pdf,.doc,.docx" onChange={(e) => setResume(e.target.files[0] || null)} />
        </label>
      </section>

      {!fixedMode && (
        <section className="panel">
          <h2>Your details</h2>
          <p className="hint">These stay the same for every recipient.</p>
          <div className="grid">
            {COMMON_FIELDS.map((f) => (
              <label key={f.key}>
                {f.label}
                <input
                  value={common[f.key] || ""}
                  placeholder={f.placeholder}
                  onChange={(e) => setCommon({ ...common, [f.key]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <h2>Recipients ({validRows.length} valid)</h2>
        <p className="hint">
          {fixedMode
            ? 'Emails are sent to the addresses below with the greeting "Hi team,".'
            : 'Company and role change per row. Recruiter name falls back to "Hiring Team" if blank.'}
        </p>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Email</th>
                {!fixedMode && ROW_FIELDS.map((f) => <th key={f.key}>{f.label}</th>)}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <input
                      type="email"
                      value={r.email}
                      className={r.email && !EMAIL_RE.test(r.email.trim()) ? "invalid" : ""}
                      onChange={(e) => updateRow(r.id, "email", e.target.value)}
                      placeholder="hr@company.com"
                    />
                  </td>
                  {!fixedMode &&
                    ROW_FIELDS.map((f) => (
                      <td key={f.key}>
                        <input value={r[f.key]} onChange={(e) => updateRow(r.id, f.key, e.target.value)} />
                      </td>
                    ))}
                  <td>
                    <button type="button" className="ghost" onClick={() => removeRow(r.id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="recipient-actions">
          <button type="button" className="secondary" onClick={() => setRows([...rows, emptyRow()])}>
            Add recipient
          </button>
          <button
            type="button"
            className="secondary"
            onClick={removeAllRows}
            disabled={!rows.some((r) => r.email || r.company || r.role || r.recruiterName)}
          >
            Remove all recipients
          </button>
        </div>

        <label className="paste">
          {fixedMode
            ? "Or paste email addresses, one per line"
            : "Or paste a list, one per line: email, company, role, recruiter name"}
          <textarea
            rows={4}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={
              fixedMode
                ? "hr@acme.com\ntalent@globex.com"
                : "hr@acme.com, Acme Corp, Java Developer, Priya\ntalent@globex.com, Globex, Backend Engineer"
            }
          />
        </label>
        <button type="button" className="secondary" onClick={addPasted} disabled={!pasted.trim()}>
          Add pasted recipients
        </button>
      </section>

      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}

      <div className="actions">
        <button type="button" className="secondary" onClick={onPreview} disabled={busy}>
          Preview first email
        </button>
        <button type="button" className="primary" onClick={onSend} disabled={busy}>
          {busy ? "Working…" : `Send to ${validRows.length} recipient${validRows.length === 1 ? "" : "s"}`}
        </button>
      </div>

      {preview && (
        <section className="panel preview">
          <h2>Preview for {preview.email}</h2>
          {preview.missingPlaceholders.length > 0 && (
            <div className="alert warn">
              No value yet for: {preview.missingPlaceholders.join(", ")}. Emails with missing values are skipped.
            </div>
          )}
          <p className="subject">{preview.subject}</p>
          <pre>{preview.body}</pre>
        </section>
      )}

      {results && (
        <section className="panel">
          <div className={`alert ${sentCount > 0 ? "success" : "warn"}`} role="status" aria-live="polite">
            {sentCount === results.length
              ? `Success! ${
                  sentCount === 1
                    ? "Email sent to 1 recipient."
                    : `Emails sent to all ${sentCount} recipients.`
                }`
              : sentCount > 0
                ? `Successfully sent to ${sentCount} of ${results.length} recipients.`
                : "No emails were sent successfully."}
          </div>
          <h2>
            Sent {sentCount} of {results.length}
          </h2>
          <ul className="results">
            {results.map((r) => (
              <li key={r.email} className={r.success ? "ok" : "fail"}>
                <span>{r.email}</span>
                <span>{r.message}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
