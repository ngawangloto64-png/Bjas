const nodemailer = require('nodemailer');
const config = require('./config');

let transporter;
function getTransport() {
  if (transporter) return transporter;
  transporter = config.smtp.host
    ? nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465,
        auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined })
    : nodemailer.createTransport({ jsonTransport: true });
  return transporter;
}

async function sendMail({ to, subject, text, html, attachments }) {
  // Connections to the mail server occasionally drop; retry those, never a rejected message.
  const TRANSIENT = ['ESOCKET', 'ECONNECTION', 'ETIMEDOUT', 'ECONNRESET', 'EDNS'];
  let info;
  for (let attempt = 1; ; attempt += 1) {
    try { info = await getTransport().sendMail({ from: config.mailFrom, to, subject, text, html, attachments }); break; }
    catch (e) {
      if (attempt >= 3 || !TRANSIENT.includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  if (!config.smtp.host) console.log(`[mail:dev] to=${to} subject="${subject}"\n${text || ''}\n`);
  return info;
}
// Checks the SMTP login without sending anything (step 7 of the SMTP setup).
async function verifyMail() {
  if (!config.smtp.host) return { ok: false, configured: false, message: 'SMTP_HOST is empty, so emails are only logged to the console.' };
  try { await getTransport().verify(); return { ok: true, configured: true, message: `Connected to ${config.smtp.host}:${config.smtp.port}` }; }
  catch (e) { return { ok: false, configured: true, message: e.message || e.code || String(e.errors?.[0]?.message || e) }; }
}
module.exports = { sendMail, verifyMail };
