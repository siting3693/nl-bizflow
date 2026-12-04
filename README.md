# NL BizFlow

Service business management platform — a multi-tenant SaaS where small service
businesses get a public website (`/b/[businessSlug]`) and manage operations
through an owner dashboard (`/owner`). Platform oversight lives at
`/platform-admin`; the marketing site lives at `/`.

## Stack

- Next.js 15 (App Router) + React 19, TypeScript (strict)
- Tailwind CSS v4
- ESLint 9 (flat config, `next/core-web-vitals` + `next/typescript`)
- Firebase (planned: Auth with Identity Platform multi-tenancy, Firestore, Storage, Admin SDK)

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in values; never commit .env.local
npm run dev                  # http://localhost:3000
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript strict check |

## Structure

```
src/
  app/               # App Router routes (/, /b/[businessSlug], /owner, /platform-admin)
  components/        # ui/ | layout/ | shared/
  features/          # feature modules (added in later phases)
  lib/               # shared utilities; lib/firebase/{client,admin}.ts
  config/            # app-level constants (routes, naming)
  types/             # shared TypeScript types
  styles/            # global styling entry point
public/
  images/
  icons/
```

## Environment & security boundaries

- `NEXT_PUBLIC_*` variables are browser-safe (Firebase web config only).
- `FIREBASE_SERVICE_ACCOUNT_JSON` and `FIREBASE_TENANT_ID` are server-only.
  `src/lib/firebase/admin.ts` must never be imported from client code — it
  guards against it at runtime.
- See `.env.example` for the full variable list (placeholders only).

## Multi-tenancy notes

- One codebase serves many businesses; each business has a unique public slug.
- Every business-owned record will carry a business identifier (tenant key).
- Business customers authenticate within their business's Firebase tenant;
  business owners and platform admins use project-level auth.
- Tenant isolation is enforced server-side in later phases.
