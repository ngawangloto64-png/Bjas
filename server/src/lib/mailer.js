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
module.exports = { sendMail };
