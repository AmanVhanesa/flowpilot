# FlowPilot

A small subscription SaaS. Users sign up, pick a plan and add their website. A background job audits the site on a schedule, an AI model reads the report, and the dashboard shows what to update.

- **Web:** Next.js (App Router), Tailwind, in [`apps/web`](apps/web)
- **API and worker:** Express, Mongoose, node-cron, in [`apps/api`](apps/api)
- [DECISIONS.md](DECISIONS.md) explains the design, [SECURITY.md](SECURITY.md) the security measures and known gaps

## Live demo

| | |
|---|---|
| App | https://flowpilot-eosin-omega.vercel.app |
| Test account | `demo@flowpilot.dev` / `demo-pass-2468` |
| Admin account | `admin@flowpilot.dev` / _add the password set on the server_ |
| Test card, payment succeeds | `4242 4242 4242 4242` |
| Test card, payment is declined | `4000 0000 0000 0002` |

With Stripe, use any future expiry date and any CVC. The API is on a free host that sleeps when idle, so the first request can take up to a minute.

## Run it locally

You need Node 22.19 or newer and MongoDB on port 27017. No keys or accounts are needed: payments are mocked, suggestions come from built-in rules and emails are printed in the API log.

```bash
npm install
npm run seed     # creates the demo and admin accounts
npm run dev      # web on http://localhost:3000, API on http://localhost:4000
```

No MongoDB? Use `docker run -d -p 27017:27017 mongo:8`, or put a free Atlas M0 connection string in `apps/api/.env`.

Log in with `demo@flowpilot.dev` / `demo-pass-2468` or `admin@flowpilot.dev` / `admin-pass-2468`. The demo account has two real websites, and their first audits start as soon as the API runs.

### Turn on the real services

Copy `apps/api/.env.example` to `apps/api/.env` and fill in what you want.

**AI.** Pick one, then restart the API:

| `AI_PROVIDER` | `AI_API_KEY` | Default model |
|---|---|---|
| `openrouter` | free key from openrouter.ai | `openrouter/free` |
| `groq` | free key from console.groq.com | `llama-3.3-70b-versatile` |
| `gemini` | free key from aistudio.google.com | `gemini-flash-latest` |
| `ollama` | none, run `ollama pull qwen2.5:3b` | `qwen2.5:3b` |

**Stripe test mode.**

1. Set `BILLING_PROVIDER=stripe` and `STRIPE_SECRET_KEY=sk_test_...`
2. Run `npm run stripe:setup -w api` to create the two prices
3. Run `stripe listen --forward-to localhost:4000/api/webhooks/stripe` and copy the secret it prints into `STRIPE_WEBHOOK_SECRET`

**Email.** Set `SMTP_URL` to a Mailtrap or Ethereal inbox.

## Commands

| | |
|---|---|
| `npm test` | API tests. They start their own in-memory MongoDB and a local test website |
| `npm run lint` | ESLint in both apps |
| `npm run typecheck` | TypeScript in both apps |
| `npm run build` | Production build of both apps |

CI runs all four on every push.

## Deploy

1. **Database:** create a free Atlas M0 cluster and allow access from anywhere, because Render's free plan has no fixed IP.
2. **API:** in Render choose New, Blueprint and select this repo. `render.yaml` describes the service. Fill in `MONGODB_URI`, `WEB_ORIGIN` (the Vercel URL, no trailing slash), `AI_API_KEY` and `ADMIN_PASSWORD`.
3. **Web:** import the repo in Vercel with `apps/web` as the root directory. Set `API_URL` to the Render URL before the first build.
4. **Stripe, if used:** add a webhook for `https://<api>/api/webhooks/stripe` with these events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.
5. **Keep it awake:** point a free uptime monitor at `https://<api>/healthz` every 10 minutes. A sleeping server runs no audits. It catches up when it wakes.

## Layout

```
apps/api/src
  routes/      HTTP: parse input, call a service, shape the answer
  services/    business rules: auth, plans, websites, billing, admin
  models/      Mongoose schemas and indexes
  jobs/        scheduler, queue, worker
  audit/       crawler, HTML parser, checks, scoring
  ai/          prompt, model client, reply validation, rule-based fallback
  billing/     gateway interface, Stripe, mock, webhook sync
apps/web/src
  app/         pages
  components/  shared UI
  proxy.ts     renews the session before a page renders
```
