# Lantern app development guide

This guide gives coding agents the product context and project conventions for changes in this repository. Follow the root `AGENTS.md` as well.

## Product

Lantern helps LGBTQ+ people make local connections through small, low-pressure meetups and welcoming community spaces. Its current launch areas are Manchester, London, Bristol, Southampton, Edinburgh, Dublin, and Llangollen. The visual identity is warm, human, outdoorsy, and reassuring rather than corporate or overly polished.

## Permanent brand tagline

The official Lantern tagline is **“From new places to familiar faces and safe spaces.”** Keep this exact wording and punctuation in the landing page, brand guide, and any future materials that use the tagline. Never remove, shorten, replace, or paraphrase it. Other supporting copy may accompany it. Keep safety claims elsewhere accurate and avoid implying a guarantee.

## Project map

- `src/app/page.tsx` is the public marketing landing page.
- `src/app/community/page.tsx` is the interactive local community experience.
- `src/app/sign-in/page.tsx` and `src/app/sign-up/page.tsx` are separate email-and-password authentication pages, sharing `src/components/auth-page.tsx`.
- `src/app/forgot-password/page.tsx` and `src/app/reset-password/page.tsx` handle password recovery.
- `src/app/auth/confirm/route.ts` exchanges Supabase PKCE magic-link codes for cookie sessions.
- `src/lib/supabase.ts` creates the browser Supabase client.
- `src/lib/supabase/proxy.ts` refreshes Supabase auth cookies for Next.js requests.
- `src/proxy.ts` is the Next.js request proxy entry point.
- `public/brand-guide.html` is a standalone, framework-free brand reference served directly as a static file.

## Stack and conventions

- Next.js 16 App Router, React, TypeScript, Tailwind CSS 4, Supabase JS, and lucide-react.
- Check the installed version's docs under `node_modules/next/dist/docs/` before changing Next.js conventions. Next.js 16 uses `proxy.ts`, not the older `middleware.ts` convention.
- Keep page metadata in the App Router metadata API. Use semantic HTML, accessible labels, visible focus states, and responsive layouts.
- Keep the landing page and brand guide aligned with the palette in `public/brand-guide.html`: forest `#183A1D`, leaf `#2A721D`, sage `#E8F0DB`, warm cream `#FAF8EF`, and lantern gold `#F4B94F`.
- Keep text warm, direct, inclusive, and low-pressure. Avoid promises that imply Lantern verifies every person or guarantees safety.

## Authentication and data

- Use `@supabase/ssr` browser/server clients so sessions live in secure cookies and survive navigation and refresh.
- Keep sign-in and sign-up as separate routes. Sign-in uses `signInWithPassword`; sign-up uses `signUp` and stores display name and pronouns as user metadata.
- Password reset requests use `resetPasswordForEmail` with a redirect through `/auth/confirm?next=/reset-password`; the callback exchanges the PKCE code with `exchangeCodeForSession` before password update.
- Keep sign-in and sign-up linked to each other, include a password recovery path, and preserve the Lantern tagline: “From new places to familiar faces and safe spaces.”
- Never put a Supabase service-role or secret key in client code or a `NEXT_PUBLIC_` variable. The browser uses the publishable key (or legacy anon key).
- Treat user metadata as profile/display data only. Never use it for authorization. Database access must be protected by appropriate Supabase RLS policies.
- Do not assume tables or policies exist. Check the project's Supabase schema and policies before changing data access behavior.
- Keep secrets out of logs, documentation, commits, and generated output. `.env.local` is ignored; document variable names in examples without values.

## Local workflow

- Install dependencies with `npm install` and use the committed lockfile.
- Run `npm run dev` for local development, `npm run lint` for linting, and `npm run build` for a production build when asked to verify changes.
- Required public environment variables: `NEXT_PUBLIC_SUPABASE_URL` and either `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- Missing Supabase build variables must not crash static prerendering. Keep the community route's setup message and never send requests through the placeholder Supabase client.
- Keep `public/brand-guide.html` self-contained and usable by opening it directly; do not make it depend on Next.js or the app runtime.
- Avoid unrelated rewrites of the community experience when working on the marketing site, authentication, or visual identity.
