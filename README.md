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

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Google sign-in

Optional. Set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` (plus `AUTH_SECRET`) to show "Continue with Google" on the login page and the "Sign-in methods" card on the Account page. Without them the app behaves exactly as before (password only).

- Linking Google retires the password for that account (set to null in the same transaction as the link). Other devices' password sessions are signed out within 5 minutes. Unlinking requires choosing a new password.
- Google sign-in never creates accounts. It signs in an existing, active person whose Tally email matches the verified Google email (case-insensitive), or whose Google account was linked earlier from Account -> Sign-in methods.
- Redirect URI to register in Google Cloud: `https://<host>/api/auth/callback/google` (and `http://localhost:3000/api/auth/callback/google` locally).
- No schema change: links live in the existing `accounts` table (`provider = 'google'`).

## Tests

`npm test` runs Vitest. DB-backed tests boot a throwaway embedded Postgres (`embedded-postgres`), apply `prisma/migrations/*/migration.sql`, and need no external database.

## Game Palace integration

Optional. Set `GAME_PALACE_LINK_SECRET` (the same value as the Game Palace's `TALLY_LINK_SECRET`) and optionally `GAME_PALACE_BASE_URL` (default `https://game-palace.chiyoung.kim`); see `.env.example`. Without the secret the feature is hidden and the endpoint returns 404.

- Every request in both directions is signed: header `X-GP-Signature: t=<unix s>,v1=<hex HMAC-SHA256>` over `${t}.${METHOD}.${pathWithQuery}.${sha256hex(body)}`; Tally rejects skew over 300s and replays seen in the last 10 minutes (in memory, per server instance).
- `POST /api/integrations/game-palace/people` provisions/links a Tally person for a Game Palace user (idempotent; never creates admins or changes roles).
- New expense: "Pull from the Game Palace" lists your trips; `/expenses/new?gp=<kind>:<id>&occasion=&date=&amount=&people=&names=` pre-fills the same way (never auto-saves).
- People are matched by `Person.gamePalaceUserId`, then by email (which then records the link). Never by name.
- Schema change: `people.gamePalaceUserId` (migration `20261120120000_add_person_game_palace_user_id`). The build does not run migrations: apply it with `npx prisma migrate deploy` against the production database BEFORE (or at) deploying.
