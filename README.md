This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Lantern Supporter billing

Supporter checkout uses Stripe Checkout for £4.99 monthly or £39.99 yearly billing. Before enabling it in an environment:

1. Apply the Supabase migrations in filename order: `202612160001_supporter_features.sql`, `202612160002_lantern_crm_and_moderation.sql`, `202612160003_crm_billing.sql`, `202612160004_add_plan_title.sql`, and `202612160005_supporter_plan_hosting_moderation.sql`.
2. Set `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `APP_URL` in the server environment. Keep all of these server-only. `APP_URL` should be the canonical HTTPS site URL; use `http://localhost:3000` during local development.
3. Configure a Stripe customer portal in the Stripe Dashboard.
4. Add a Stripe webhook pointing to `/api/supporter/webhook` for `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `invoice.paid`, `invoice.payment_failed`, and `charge.refunded`.

Only signed Stripe subscription events grant or remove supporter access. Checkout returning to the site does not grant membership by itself. The profile badge is shown on `/profile` only. The current Supabase project has no existing tables, so its existing community data tables still need their own schema setup before the community features can run against it.

The staff CRM is available from the discreet cog at the bottom-left of the landing page. Configure `LANTERN_CRM_ADMIN_EMAILS` with the initial administrator email(s); administrators can then grant existing accounts CRM roles. Only active Supporters can submit plans, and submitted plans stay hidden from the community until staff approve them in the CRM. All CRM roles can manage members, moderate plans, add Safe Space venues, and use billing tools. Billing uses Stripe-hosted Checkout and never collects card details in Lantern. Catalog one-time prices must be active GBP prices in Stripe; staff-entered payments are limited to £10,000 per payment.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy to Cloudflare Workers

In Workers Builds settings, set the build command to `npm run build:cloudflare` and the deploy command to `npx wrangler deploy`. Do not use `npm run build` as the Workers Builds command: it only runs the Next.js build and does not create the `.open-next` files required for deployment. The `build:cloudflare` script runs the OpenNext adapter build, which invokes `npm run build` internally.

For local builds and deployment, use `npm run preview` and `npm run deploy`.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
