require('dotenv').config();
const env = process.env;
module.exports = {
  port: Number(env.PORT || 4000),
  clientUrl: env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: env.JWT_SECRET || 'dev-secret',
  jwtExpiresIn: env.JWT_EXPIRES_IN || '8h',
  smtp: { host: env.SMTP_HOST, port: Number(env.SMTP_PORT || 587), user: env.SMTP_USER, pass: env.SMTP_PASS },
  mailFrom: env.MAIL_FROM || env.SMTP_FROM || 'BJAS <no-reply@bjas.gov.bt>',
  ndiMode: env.NDI_MODE || 'mock',
  dcrcMode: env.DCRC_MODE || 'mock',
  zestMode: env.ZEST_MODE || 'mock',
  dcrcUrl: env.DCRC_API_URL,
  zestUrl: env.ZEST_API_URL,
  // Bhutan NDI – defaults are the documented STAGING endpoints; set production values in .env
  ndiAuthUrl: env.NDI_AUTH_URL || 'https://staging.bhutanndi.com/authentication/v1/authenticate',
  ndiVerifierUrl: env.NDI_VERIFIER_URL || 'https://demo-client.bhutanndi.com',
  ndiSchemaId: env.NDI_SCHEMA_ID || 'https://dev-schema.ngotag.com/schemas/c7952a0a-e9b5-4a4b-a714-1e5d0a1ae076', // Foundational ID (staging)
  ndiProofTtlSeconds: Number(env.NDI_PROOF_TTL_SECONDS || 300),
  ndiClientId: env.NDI_CLIENT_ID,
  ndiClientSecret: env.NDI_CLIENT_SECRET,
  ndiGrantType: env.NDI_GRANT_TYPE || 'client_credentials',
  devEchoOtp: env.DEV_ECHO_OTP === 'true' && env.NODE_ENV !== 'production',
  mfaEnabled: env.MFA_ENABLED !== 'false',
  uploadDir: require('path').join(__dirname, '..', '..', 'uploads'),
};
