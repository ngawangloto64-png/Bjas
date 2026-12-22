# Bhutan NDI integration notes

BJAS uses Bhutan NDI (Bhutan National Digital Identity) for passwordless login and for eKYC
registration. The code lives in `server/src/integrations/ndi.js`. The popup and button follow
the NDI UI Specifications v3 and are in `client/src/components/ndi/`.

## Credential requested

**Foundational ID.** The full schema is in [`foundational-id.schema.json`](foundational-id.schema.json).
Its attributes are Full Name, Gender, Date of Birth, ID Type, ID Number, Citizenship, Blood Type and revocation_id.

BJAS requests only two of them:

| Attribute | Used as |
|---|---|
| `ID Number` | CID. It is matched to `User.cid` to log the user in. |
| `Full Name` | The user's name, and the identity used during registration. |

To request more attributes, add them to the `proofAttributes` list in `createProofRequest()` in `ndi.js`.

## Settings (`server/.env`)

| Variable | Staging default (built in) | Notes |
|---|---|---|
| `NDI_MODE` | — | `live` uses the real NDI service. `mock` is offline testing. |
| `NDI_CLIENT_ID`, `NDI_CLIENT_SECRET` | — | Issued by the NDI team. Never commit them. |
| `NDI_AUTH_URL` | `https://staging.bhutanndi.com/authentication/v1/authenticate` | |
| `NDI_VERIFIER_URL` | `https://demo-client.bhutanndi.com` | |
| `NDI_SCHEMA_ID` | `https://dev-schema.ngotag.com/schemas/c7952a0a-e9b5-4a4b-a714-1e5d0a1ae076` | The Foundational ID schema on staging. Production uses a different value, supplied by the NDI team. |
| `NDI_PROOF_TTL_SECONDS` | `300` | How long the QR code stays valid. |

## Flow

1. BJAS obtains an access token (client_credentials).
2. `POST /verifier/v1/proof-request` returns a proof request: the QR code (`proofRequestURL`) and the wallet link (`deepLinkURL`).
3. BJAS polls `GET /verifier/v1/proof-request/{threadId}/presentation`:
   - `409 processing` means keep waiting.
   - `200` means NDI returned a result. Success is `verification_result: "ProofValidated"`.
4. The `ID Number` from the proof is matched to a BJAS account:
   - If it matches, the user is logged in.
   - If it doesn't, the user is offered registration with Bhutan NDI.

Staging links only open in the **Demo Bhutan NDI app** (`bhutanndidemo://`). Production requires approval
from the Bhutan NDI team.
