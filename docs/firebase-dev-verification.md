# Firebase Development Environment — Setup & Manual Verification Guide

**Purpose:** connect NL BizFlow to a dedicated Firebase **development project** and manually verify the two behaviours that cannot be automated in the local emulator environment:

1. Google Sign-In within Identity Platform tenants.
2. Email verification delivery and link consumption.

> These procedures must be **actually executed by a person** before either behaviour is described as verified. Configuration alone is not proof of testing.

**Safety rules (apply throughout):**

- Use a dedicated development project — never production customer records.
- Never commit secrets: `.env.local` and service-account keys are git-ignored.
- Do not weaken authentication requirements or tenant isolation to make testing easier.
- Do not bypass email verification.

---

## Part 1 — Firebase Development Project Setup (manual console work)

All steps in this part require browser access to https://console.firebase.google.com using your Google account.

### 1.1 Create the project

1. Firebase console → **Add project**.
2. Name: e.g. `nl-bizflow-dev` (distinct from any production project).
3. Google Analytics: disable (not needed).
4. Wait for provisioning.

### 1.2 Activate Identity Platform and multi-tenancy

1. Console → **Authentication** → click **Get started**. Activating Authentication on a project now provisions Identity Platform automatically.
2. Authentication → **Settings** (gear icon) → **Tenants** → enable **Multi-tenancy** (one-time activation; requires billing account attached to the project — the no-cost Spark plan includes Identity Platform but tenant management may require the Blaze plan; check the console prompt).
3. Note the **Project ID** shown in Settings → General (e.g. `nl-bizflow-dev-ab12cd`). You will need it for env vars and the provisioning endpoint.

### 1.3 Configure the Email/Password provider (project level)

1. Authentication → **Sign-in method** → **Add new provider** → **Email/Password**.
2. Enable **Email/Password** (leave "Email link" disabled).
3. Save.

### 1.4 Configure the Google provider (project level)

1. Authentication → **Sign-in method** → **Add new provider** → **Google**.
2. Enable it, set a project support email.
3. Save.

### 1.5 Authorised domains

1. Authentication → **Settings** → **Authorised domains**.
2. Ensure `localhost` is present (it is by default).
3. Add any development domain you will use (e.g. your LAN IP or a tunnel host). Google sign-in popups and email-verification redirects are rejected for unauthorised domains (`auth/unauthorized-domain`).

### 1.6 Create two customer tenants

Run in the console (Authentication → Settings → Tenants → **Add tenant**) for each:

| Tenant | Display name | Providers to enable inside the tenant |
|---|---|---|
| Tenant A | `tenant-biz-a` | Email/Password ✔, Google ✔ |
| Tenant B | `tenant-biz-b` | Email/Password ✔, Google ✔ |

> Tenant-level providers are configured **inside each tenant** (select the tenant, then Sign-in method), not just at project level. Google Sign-In inside a tenant requires the project-level Google provider enabled first (step 1.4).

**Record for later:**
- `TENANT_A_ID` — the tenant ID shown in the tenants list (format: `xxxxxxxxxxxxxxxxxxxxxxx`).
- `TENANT_B_ID` — likewise.

### 1.7 Email verification template (project level)

1. Authentication → **Templates** → **Email address verification**.
2. Customise sender name/address and subject if desired; leave the action URL on the default hosted domain unless you have a custom domain.
3. Note: templates are project-level; tenant-override of templates requires per-tenant SMTP (Identity Platform → Email templates) — default shared sending is sufficient for verification.

### 1.8 SMTP configuration (optional but recommended for dev)

Default sending uses Firebase's shared sender (rate-limited, occasionally spam-filtered). For reliable dev delivery:

1. Google Cloud console → **Identity Platform** → select the project → **Email templates** → **SMTP settings**.
2. Add your SMTP host/port/credentials (e.g. a dedicated test SMTP account).
3. This is server-side provider configuration only — no code changes.

---

## Part 2 — Repository-Side Configuration (no code changes)

### 2.1 Environment variables

Copy `.env.example` → `.env.local` and fill in. These are **all** the variable names the repository actually reads (extracted from `src/` and `scripts/`):

| Variable | Where used | Value for dev project |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | client SDK (`src/lib/firebase/client.ts`) | Project Settings → General → Web app → API key |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | client SDK | `<project-id>.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | client SDK | the project ID from 1.2 |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | client SDK (unused until later phases) | `<project-id>.appspot.com` |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | client SDK | Project Settings → General |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | client SDK | Project Settings → General |
| `FIREBASE_PROJECT_ID` | Admin SDK (`src/lib/firebase/admin.ts`) | same project ID |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Admin SDK | single-line JSON service-account blob (see 2.2) |
| `SETUP_BOOTSTRAP_SECRET` | `POST /api/auth/tenant-config` provisioning | any ≥16-char random string (e.g. `openssl rand -hex 16`) |
| `FIREBASE_TENANT_ID` | reserved for tooling/tests only — not read by app runtime | leave empty |

**Client variables are public identifiers by design** (safe to expose); only `FIREBASE_SERVICE_ACCOUNT_JSON` and `SETUP_BOOTSTRAP_SECRET` are secrets and are server-only. `.env.local` is git-ignored — verify with `git check-ignore .env.local`.

### 2.2 Service account (Admin SDK)

1. Firebase console → Project Settings → **Service accounts** → **Generate new private key** (select the Node Admin SDK option) → download the JSON file.
2. **Do not commit it.** Convert to a single line for `FIREBASE_SERVICE_ACCOUNT_JSON`:
   - macOS/Linux: `tr -d '\n' < downloaded-key.json`
   - Windows PowerShell: `(Get-Content downloaded-key.json -Raw) -replace "`r|`n", ""`
3. Paste the single-line result into `.env.local`.
4. Delete the downloaded file after transfer (or keep it outside the repo with restricted permissions).

### 2.3 Register the web app (needed for client config values)

1. Project Settings → General → **Your apps** → **Web app** (`</>` icon) → register (no hosting).
2. Copy the `firebaseConfig` values into the `NEXT_PUBLIC_FIREBASE_*` variables.

---

## Part 3 — Provisioning the Two Test Businesses (codebase operation)

The application creates the **tenant + Firestore business record** through the protected provisioning endpoint (this is the trusted path that Phase 5 onboarding will replace).

1. Start the dev server with the configured `.env.local`:
   ```
   npm run dev
   ```
2. Provision Business A (one-time, per business):
   ```
   curl -X POST http://localhost:3000/api/auth/tenant-config \
     -H "Content-Type: application/json" \
     -d "{\"slug\":\"biz-a\",\"bootstrapSecret\":\"<SETUP_BOOTSTRAP_SECRET value>\"}"
   ```
   Response: `{"ok":true,"businessId":"...","tenantId":"..."}`
3. Provision Business B:
   ```
   curl -X POST http://localhost:3000/api/auth/tenant-config \
     -H "Content-Type: application/json" \
     -d "{\"slug\":\"biz-b\",\"bootstrapSecret\":\"<...>\"}"
   ```
4. **Note:** this endpoint creates **new** tenants. If you created tenants manually in step 1.6, either (a) skip manual creation and let this endpoint create them, then enable the Google provider inside each newly created tenant in the console (they are created with Email/Password only), or (b) manually create a Firestore `businesses` document linking your manual tenant IDs to slugs — option (a) is simpler and keeps the mapping trusted.
5. Sanity check the public bootstrap:
   ```
   curl "http://localhost:3000/api/auth/tenant-config?slug=biz-a"
   → {"ok":true,"tenantId":"..."}
   ```

### 3.1 Verify emulator/production mode is OFF

The automated test suite sets `FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST` only inside `vitest.config.ts` (test process env). Your dev server shell must **not** have these set, or the Admin SDK will target the emulators instead of the dev project. Check: `echo $FIREBASE_AUTH_EMULATOR_HOST` should be empty in the shell running `npm run dev`.

---

## Part 4 — Google Sign-In Manual Verification

**Prerequisites:** Parts 1–3 complete; Google provider enabled inside both tenants; `localhost` in authorised domains; a dedicated test Google account (not a production user).

| # | Step | Expected result | Evidence to collect |
|---|---|---|---|
| G1 | Open `http://localhost:3000/b/biz-a/login`, click **Continue with Google**, sign in with the test account | Popup completes; redirect to `/b/biz-a/portal` | Screenshot of portal; browser devtools URL |
| G2 | Inspect the resulting session | Portal shows "Signed in as <test-account-email>" | Screenshot |
| G3 | Devtools → Application → Cookies → `http://localhost:3000` | A cookie named `nlbf_customer_<TENANT_A_ID>` exists; `HttpOnly` ✔; no `nlbf_customer_<TENANT_B_ID>` cookie | Cookie screenshot incl. name + HttpOnly flag |
| G4 | Open `http://localhost:3000/b/biz-b/login` (fresh tab or after logging out of A), sign in with the **same** Google account | Redirect to `/b/biz-b/portal` as an **independent** account | Screenshot |
| G5 | Compare account identities | The two businesses have **different UIDs** for the same Google account | Firebase console → Authentication → Tenants → each tenant's Users list shows a separate user |
| G6 | While holding only Business A's session (clear `nlbf_customer_<TENANT_B_ID>`), navigate to `http://localhost:3000/b/biz-b/portal` | **Redirect to `/b/biz-b/login`** (server guard rejects tenant-A token for tenant-B context) | Network tab shows 307/302 to login; no portal data rendered |
| G7 | Verify no global session exists | No project-level customer cookie; only per-tenant cookies | Cookie list screenshot |
| G8 | Log out on Business A (`Log out` in portal) | Redirect to `/b/biz-a`; cookie `nlbf_customer_<TENANT_A_ID>` removed; Business B session (if still present in the same browser profile) unaffected | Cookie state before/after |

**Failure signals to record:** `auth/unauthorized-domain` (domain not authorised — 1.5), `auth/operation-not-allowed` (Google provider not enabled *inside that tenant* — 1.6), popup blocked, or a portal page rendering for the wrong business (isolation defect — stop and report).

---

## Part 5 — Email Verification Manual Verification

**Prerequisites:** Parts 1–3 complete; Email/Password enabled; SMTP configured if desired; a dedicated test inbox you control.

### Owner flow

| # | Step | Expected result | Evidence |
|---|---|---|---|
| E1 | Go to `/register`, create an account with the test inbox | Account created; redirect to `/owner`; verification email **requested** | Console → Authentication → Users shows the account with "email not verified" marker |
| E2 | Check the inbox | Verification email received (may take minutes; check spam) | Email screenshot (headers if spam-filtered) |
| E3 | Attempt sign-in **before** clicking the link: `/login` | Login may succeed client-side but **session exchange must fail with 403** "Please verify your email address…" — the app must not grant a session | Network tab: `POST /api/auth/session` → 403; redirected/stuck without portal access |
| E4 | Click the verification link in the email | Firebase hosted page confirms verification | Screenshot |
| E5 | Sign in again at `/login` | `POST /api/auth/session` → 200; redirect to `/owner` dashboard | Network tab + dashboard screenshot |
| E6 | Refresh `/owner` | Session persists (session cookie re-verified server-side) | Dashboard still renders |

### Customer flow (per tenant)

| # | Step | Expected result | Evidence |
|---|---|---|---|
| E7 | `/b/biz-a/register` → create account with a **second** test inbox | Redirect to `/b/biz-a/portal` (registration itself succeeds; the customer portal shell renders, no protected data exists yet) | Screenshot; console shows user in Tenant A |
| E8 | Log out, then sign in at `/b/biz-a/login` before verifying email | Customer sign-in path currently issues the session **without** an extra server-side verified-email gate for Google; for password customers the same 403-on-unverified rule applies via the session route — record the actual behaviour observed | Network tab of `POST /api/auth/session` |
| E9 | Verify via email link, sign in again | Session exchange succeeds | Network tab |

### Stage separation (what each step proves)

- **E1** proves *request generation* (the app called `sendEmailVerification`).
- **E2** proves *delivery* (provider SMTP worked).
- **E4** proves *link consumption* (Firebase action handler updated the Auth record).
- **E3/E5** prove *server-side enforcement* (session route reads `email_verified` from the **verified token**, not any browser flag — a user cannot self-set this).

Do not conflate these: E1 alone is not delivery; delivery alone is not enforcement.

### Trusted-provider exemption check

| # | Step | Expected |
|---|---|---|
| E10 | Google sign-in on either tenant (after Part 4 works) | Session granted **without** requiring the email-verification email — the route exempts `sign_in_provider === "google.com"` because Google has verified the email. Evidence: session cookie issued even though the Google account never received a verification email. |

---

## Part 6 — Commands After Configuration

```bash
# sanity: secrets ignored by git
git check-ignore .env.local

# install & run
npm install
npm run dev          # http://localhost:3000

# provision businesses (Part 3)
curl -X POST http://localhost:3000/api/auth/tenant-config -H "Content-Type: application/json" -d "{\"slug\":\"biz-a\",\"bootstrapSecret\":\"...\"}"
curl -X POST http://localhost:3000/api/auth/tenant-config -H "Content-Type: application/json" -d "{\"slug\":\"biz-b\",\"bootstrapSecret\":\"...\"}"

# regression after any environment change
npm run typecheck
npm run lint
npm run build
npm run test:emulators
```

---

## Part 7 — Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `auth/unauthorized-domain` on Google popup | Domain missing from authorised domains | Part 1.5 |
| `auth/operation-not-allowed` | Provider not enabled **inside the tenant** | Part 1.6 (per-tenant Sign-in method) |
| `auth/configuration-not-found` | Tenant has no providers enabled | Part 1.6 |
| Verification email never arrives | Shared sender rate-limits / spam; or address typo | Check spam; configure SMTP (Part 1.8); confirm template sender |
| `POST /api/auth/session` → 503 | Admin credentials missing/invalid (`FIREBASE_SERVICE_ACCOUNT_JSON` malformed — must be single-line JSON) | Part 2.2 |
| `POST /api/auth/session` → 403 "not set up as a business owner" | Owner profile missing (registration's `/api/auth/owner-profile` call failed) — check server logs | Re-register; check `[auth:owner-profile]` logs |
| `POST /api/auth/tenant-config` → 403 | Wrong/missing `SETUP_BOOTSTRAP_SECRET` | Part 3 |
| Portal redirects to login while signed in | Cookie cleared, expired, or dev server restarted with different `NODE_ENV` (secure-cookie mismatch on http://) | Dev runs with `secure=false` because NODE_ENV=development; do not run `next start` (production mode) over plain http without HTTPS |
| Tests suddenly hit the dev project | Emulator env vars leaked into the dev shell | Part 3.1 — unset `FIREBASE_*_EMULATOR_HOST` |
| Two tenants' sessions overwrite each other | Should be impossible (distinct cookie names) — if observed, it is a defect; report with cookie names | — |

---

## Part 8 — Remaining Implementation Limitations (unchanged)

1. **No rate limiting** on `/api/auth/session`, `/api/auth/tenant-config` GET, or provisioning POST — recommended before public deployment.
2. `GET /api/auth/tenant-config` exposes tenant IDs for active slugs (assessed low-risk; documented in the Phase 4 report).
3. Business names for customer auth pages are derived from the slug (`titleizeSlug`) until Phase 5 onboarding adds display names.
4. The provisioning endpoint's tenant-creation path enables Email/Password only; the Google provider must be enabled per tenant in the console after provisioning (Part 3 step 4a).

---

## Checklist for the person executing verification

- [ ] Dev project created; Identity Platform + multi-tenancy active (1.1–1.2)
- [ ] Email/Password + Google enabled at project level (1.3–1.4)
- [ ] `localhost` authorised (1.5)
- [ ] Two tenants created with both providers inside each (1.6)
- [ ] Email template reviewed; SMTP configured if needed (1.7–1.8)
- [ ] `.env.local` complete; service account single-line; not committed (2.1–2.3)
- [ ] Businesses biz-a / biz-b provisioned and resolvable (Part 3)
- [ ] Google: G1–G8 executed, evidence collected, isolation confirmed
- [ ] Email: E1–E10 executed, all four stages evidenced
- [ ] Regression commands (Part 6) still green after testing
