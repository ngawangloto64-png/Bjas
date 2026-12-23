// Branded HTML emails. Built with tables and inline styles so they render the same
// in Gmail, Outlook and phone mail apps. The banner is embedded in the message
// (cid:) so it shows even when the server is not reachable from the internet.
const path = require('path');
const config = require('./config');

const BANNER_CID = 'bjas-banner@bjas';
const bannerAttachment = () => ({
  filename: 'bjas-banner.png',
  path: path.join(__dirname, '../../assets/email/bjas-banner.png'),
  cid: BANNER_CID,
});

const GREEN = '#173d33';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

// Outer frame shared by every branded email: banner, green title band, body, footer.
// band: true puts the title on a green band; false shows a round icon with the title under the banner.
function layout({ preheader, title, subtitle, body, band = true, icon, footerNote = 'This is an automated email. Please do not reply.' }) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#eef2f0;${FONT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f0;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dfe6e2">
  <tr><td style="background:#ffffff;padding:16px 18px 12px">
    <img src="cid:${BANNER_CID}" width="564" alt="Bhutan Journal of Animal Science" style="display:block;width:100%;max-width:564px;height:auto;border:0">
  </td></tr>
  ${band ? `<tr><td align="center" style="background:${GREEN};padding:22px 24px">
    <div style="font-size:22px;line-height:1.3;font-weight:700;color:#ffffff">${esc(title)}</div>
    ${subtitle ? `<div style="font-size:14px;line-height:1.5;color:#cfe3da;padding-top:6px">${esc(subtitle)}</div>` : ''}
  </td></tr>` : `<tr><td style="background:${GREEN};height:5px;line-height:5px;font-size:0">&nbsp;</td></tr>
  <tr><td align="center" style="padding:26px 24px 0">
    ${icon ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;border-radius:32px;background:#e3f4ea;font-size:28px;line-height:64px">${icon}</td></tr></table>` : ''}
    <div style="font-size:21px;line-height:1.3;font-weight:700;color:#1f2933;padding-top:14px">${esc(title)}</div>
    ${subtitle ? `<div style="font-size:14px;line-height:1.5;color:#6b7c75;padding-top:6px">${esc(subtitle)}</div>` : ''}
  </td></tr>`}
  <tr><td style="padding:26px 28px 8px;font-size:15px;line-height:1.6;color:#1f2933">${body}</td></tr>
  <tr><td style="padding:8px 28px 24px">
    <div style="border-top:1px solid #e5ebe8;padding-top:16px;text-align:center;font-size:12px;line-height:1.6;color:#6b7c75">
      Bhutan Journal of Animal Science<br>${esc(footerNote)}
    </div>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}

const button = (url, label, sub) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 10px">
  <tr><td align="center" style="background:${GREEN};border-radius:12px">
    <a href="${esc(url)}" style="display:block;padding:16px 20px;color:#ffffff;text-decoration:none;font-size:15px;line-height:1.5">
      ${sub ? `<span style="display:block;color:#cfe3da;font-size:14px">${esc(sub)}</span>` : ''}
      <strong>${esc(label)} &rarr;</strong>
    </a>
  </td></tr>
</table>`;

// Sent once, when an administrator creates an account (or approves a registration).
function welcomeEmail({ name, email, roleNames = [], tempPassword, ndi }) {
  const loginUrl = `${config.clientUrl}/login`;
  const roles = roleNames.map((r) => `<span style="display:inline-block;margin:0 6px 6px 0;padding:3px 10px;border-radius:999px;background:#e3f4ea;color:#17663f;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase">${esc(r)}</span>`).join('');
  const label = (t) => `<div style="font-size:14px;font-weight:700;color:#1f2933;padding-top:12px">${t}</div>`;
  const body = `
    <p style="margin:0 0 14px">Dear ${esc(name)},</p>
    <p style="margin:0 0 14px">Welcome to the Bhutan Journal of Animal Science platform.</p>
    <p style="margin:0 0 18px">An account has been created for you, and you have been assigned the following access ${roleNames.length > 1 ? 'roles' : 'role'}:</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f9f7;border:1px solid #e1e9e5;border-radius:12px">
      <tr><td style="padding:14px 18px 16px">
        <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6b7c75">Account details</div>
        ${label('Login email')}
        <div style="padding-top:4px"><a href="mailto:${esc(email)}" style="color:#1f2933;text-decoration:none">${esc(email)}</a></div>
        ${label(roleNames.length > 1 ? 'Assigned roles' : 'Assigned role')}
        <div style="padding-top:6px">${roles}</div>
        ${label('Temporary password')}
        <div style="padding-top:6px"><span style="display:inline-block;padding:6px 12px;border-radius:8px;background:#1f2933;color:#ffffff;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:15px;letter-spacing:.06em">${esc(tempPassword)}</span></div>
      </td></tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;border:1px solid #e1e9e5;border-radius:12px">
      <tr><td style="padding:14px 18px">
        <div style="font-size:15px;font-weight:700;color:#1f2933">&#128737;&#65039; Security reminder</div>
        <div style="padding-top:6px;color:#3d4b45">For your account security, you will be required to change your temporary password upon your first login.</div>
      </td></tr>
    </table>
    ${button(loginUrl, 'Open BJAS', 'Access your BJAS account')}
    ${ndi ? '<p style="margin:0 0 6px;text-align:center;font-size:13px;color:#6b7c75">Alternatively, you can securely sign in using Bhutan NDI.</p>' : ''}`;
  const text = [
    `Dear ${name},`, '',
    'Welcome to the Bhutan Journal of Animal Science platform.',
    'An account has been created for you.', '',
    `Login email: ${email}`,
    `Assigned ${roleNames.length > 1 ? 'roles' : 'role'}: ${roleNames.join(', ')}`,
    `Temporary password: ${tempPassword}`, '',
    'You will be required to change your temporary password upon your first login.',
    `Open BJAS: ${loginUrl}`,
    ndi ? 'Alternatively, you can securely sign in using Bhutan NDI.' : '',
  ].filter((l) => l !== null).join('\n');
  return {
    subject: '[BJAS] Welcome to BJAS – your account has been created',
    html: layout({ preheader: 'Your BJAS account is ready. Sign in with the temporary password inside.', title: 'Welcome to BJAS!', subtitle: 'Your account has been successfully created.', body }),
    text,
    attachments: [bannerAttachment()],
  };
}

// Sent after a user resets their own password with an emailed code.
function passwordResetEmail({ name }) {
  const loginUrl = `${config.clientUrl}/login`;
  const body = `
    <p style="margin:0 0 14px">Dear ${esc(name || 'User')},</p>
    <p style="margin:0 0 14px">This email is to inform you that the password associated with your <strong>Bhutan Journal of Animal Science (BJAS)</strong> account has been successfully reset.</p>
    <p style="margin:0 0 18px">If you initiated this request, no further action is required. You can now sign in using your new password.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f9f7;border:1px solid #e1e9e5;border-radius:12px">
      <tr><td style="padding:14px 18px">
        <div style="font-size:15px;font-weight:700;color:#1f2933">&#128737;&#65039; Didn&#39;t request this change?</div>
        <div style="padding-top:8px;color:#3d4b45">If you did not reset your password, your account security may be at risk.</div>
        <div style="padding-top:6px;color:#3d4b45">Please contact the BJAS System Administrator immediately for assistance, or contact <a href="mailto:dsd@tech.gov.bt" style="color:#17663f;font-weight:600">dsd@tech.gov.bt</a>.</div>
      </td></tr>
    </table>
    ${button(loginUrl, 'Sign in to BJAS', 'Access your BJAS account')}
    <p style="margin:0 0 6px;text-align:center;font-size:13px;color:#6b7c75">For your security, never share your password with anyone.</p>`;
  const text = [
    `Dear ${name || 'User'},`, '',
    'The password associated with your Bhutan Journal of Animal Science (BJAS) account has been successfully reset.',
    'If you initiated this request, no further action is required. You can now sign in using your new password.', '',
    "Didn't request this change?",
    'If you did not reset your password, your account security may be at risk.',
    'Please contact the BJAS System Administrator immediately for assistance, or contact dsd@tech.gov.bt.', '',
    `Sign in to BJAS: ${loginUrl}`,
    'For your security, never share your password with anyone.',
  ].join('\n');
  return {
    subject: '[BJAS] Your password has been reset',
    html: layout({ preheader: 'Your BJAS password was reset. If this was not you, contact the system administrator.', title: 'Your password has been reset', subtitle: 'A security notification regarding your BJAS account.', body, band: false, icon: '&#128274;', footerNote: 'Automated security notification. Please do not reply.' }),
    text,
    attachments: [bannerAttachment()],
  };
}

// The 6-digit verification code: password reset, sign-in, or a guest verifying their email.
const OTP_COPY = {
  RESET: {
    subject: '[BJAS] Your password reset verification code',
    subtitle: 'A password reset verification code has been requested for your BJAS account.',
    intro: 'Use the verification code below to proceed with resetting your BJAS account password.',
    ignore: 'If you did not initiate this request, simply ignore this email. Your password will remain unchanged.',
  },
  LOGIN: {
    subject: '[BJAS] Your sign-in verification code',
    subtitle: 'A sign-in verification code has been requested for your BJAS account.',
    intro: 'Use the verification code below to finish signing in to your BJAS account.',
    ignore: 'If you did not try to sign in, someone may know your password. Change it and contact the BJAS System Administrator.',
  },
  GUEST_SUBMISSION: {
    subject: '[BJAS] Your email verification code',
    subtitle: 'An email verification code has been requested to continue on BJAS.',
    intro: 'Use the verification code below to verify your email address and continue on BJAS.',
    ignore: 'If you did not initiate this request, simply ignore this email.',
  },
};
function otpEmail({ purpose, code, name, minutes = 10 }) {
  const copy = OTP_COPY[purpose] || OTP_COPY.GUEST_SUBMISSION;
  const loginUrl = `${config.clientUrl}/login`;
  const notes = ['Never share this verification code with anyone.', 'BJAS administrators will never ask you to disclose your OTP.', copy.ignore];
  const body = `
    <p style="margin:0 0 14px">Dear ${esc(name || 'User')},</p>
    <p style="margin:0 0 20px">${esc(copy.intro)}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:4px 0 22px">
      <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b7c75">Your verification code</div>
      <div style="padding:10px 0 12px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:34px;line-height:1.2;font-weight:700;letter-spacing:.14em;color:#17663f">${esc(code)}</div>
      <span style="display:inline-block;padding:4px 12px;border-radius:999px;background:#fdeadd;color:#b4441a;font-size:12px;font-weight:600">&#9201; Expires in ${esc(minutes)} minutes</span>
    </td></tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f9f7;border:1px solid #e1e9e5;border-radius:12px">
      <tr><td style="padding:14px 18px">
        <div style="font-size:15px;font-weight:700;color:#1f2933">&#128737;&#65039; Security notice</div>
        <ul style="margin:8px 0 0;padding:0 0 0 20px;color:#3d4b45">${notes.map((n) => `<li style="padding:2px 0">${esc(n)}</li>`).join('')}</ul>
      </td></tr>
    </table>
    ${button(loginUrl, 'Open BJAS', 'Return to BJAS')}`;
  const text = [
    `Dear ${name || 'User'},`, '',
    copy.intro, '',
    `Your verification code: ${code}`,
    `Expires in ${minutes} minutes.`, '',
    'Security notice:',
    ...notes.map((n) => `- ${n}`), '',
    `Open BJAS: ${loginUrl}`,
  ].join('\n');
  return {
    subject: copy.subject,
    html: layout({ preheader: `Your BJAS verification code. It expires in ${minutes} minutes.`, title: 'Verify Your Identity', subtitle: copy.subtitle, body, band: false, icon: '&#9993;&#65039;', footerNote: 'Automated email notification. Please do not reply.' }),
    text,
    attachments: [bannerAttachment()],
  };
}

module.exports = { welcomeEmail, passwordResetEmail, otpEmail, layout, button, bannerAttachment };
