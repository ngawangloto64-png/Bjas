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
  const info = await getTransport().sendMail({ from: config.mailFrom, to, subject, text, html, attachments });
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
