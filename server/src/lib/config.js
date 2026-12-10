require('dotenv').config();
const env = process.env;
module.exports = {
  port: Number(env.PORT || 4000),
  clientUrl: env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: env.JWT_SECRET || 'dev-secret',
  jwtExpiresIn: env.JWT_EXPIRES_IN || '8h',
  smtp: { host: env.SMTP_HOST, port: Number(env.SMTP_PORT || 587), user: env.SMTP_USER, pass: env.SMTP_PASS },
  mailFrom: env.MAIL_FROM || 'BJAS <no-reply@bjas.gov.bt>',
  ndiMode: env.NDI_MODE || 'mock',
  dcrcMode: env.DCRC_MODE || 'mock',
  zestMode: env.ZEST_MODE || 'mock',
  dcrcUrl: env.DCRC_API_URL,
  zestUrl: env.ZEST_API_URL,
  ndiVerifierUrl: env.NDI_VERIFIER_URL,
  devEchoOtp: env.DEV_ECHO_OTP === 'true' && env.NODE_ENV !== 'production',
  mfaEnabled: env.MFA_ENABLED !== 'false',
  uploadDir: require('path').join(__dirname, '..', '..', 'uploads'),
};
