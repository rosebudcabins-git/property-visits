# Tour Manager

A property-tour manager for real-estate agents. Each agent signs in, manages
their own clients, builds per-client property shortlists, and (in later phases)
plans map-optimized showing tours and records ratings/notes per showing.

**This repo is Phase 1: the foundation + one working vertical slice.** It is
architected for the full tour/notes loop, but that loop is not built yet.

---

## Architecture (plain-language)

```
   Browser (React + Vite, hosted on Netlify)
     │
     ├── Firebase Auth ............ Google + Email/Password sign-in
     ├── Firestore (direct) ....... per-agent private data, guarded by rules
     ├── Mapbox (direct) .......... address autocomplete + coordinates
     │
     └── Netlify Function  ──────►  Anthropic API (the ONE AI call: tour recap)
         (/.netlify/functions/         │
          tour-recap)                  └──► writes a row to Firestore `usage_log`
             ▲
             │ verifies the caller's Firebase ID token first (Admin SDK)
```

- **Nothing secret is in the browser.** The Anthropic key and the Firebase
  Admin credential live only in Netlify's server-side env vars.
- **Data isolation is enforced by the database**, not app code. See
  [`firestore.rules`](firestore.rules).

---

## Data model (Firestore)

Everything is nested under the agent, so isolation is structural:

```
/agents/{agentId}                         profile (email, displayName)
        /clients/{clientId}               name, email, phone, buyBoxNotes
        /properties/{propertyId}          formattedAddress, normalizedAddress,
                                          latitude, longitude, price, beds,
                                          baths, sqft, daysOnMarket, source
        /interests/{interestId}           clientId, propertyId, level
                                          (hot/warm/cold), status, source, dateAdded
        /visits/{visitId}                 clientId, date, label, status   (Phase 2)
        /stops/{stopId}                   visitId, propertyId, order,
                                          arrivalTime, rating, note        (Phase 2)

/usage_log/{entryId}                      agentId, timestamp, feature, model,
                                          inputTokens, outputTokens, costUsd
                                          (server-written; agents can't read it)
```

Modeling rules honored: per-showing notes live on **Stops** (not Property/Client);
interest **level** lives on **Interest**; Properties are **per-agent** and deduped
on a **normalized address**. `visits`/`stops` are defined in the rules/model but
their UI is Phase 2.

---

## Tech stack

| Layer            | Choice                              | Version |
|------------------|-------------------------------------|---------|
| Frontend         | React                               | 18.3    |
| Build/dev server | Vite                                | 6.4     |
| Hosting          | Netlify (free Starter tier)         | —       |
| Auth + DB        | Firebase (Spark/free): Auth + Firestore | firebase 12.15 |
| Serverless       | 1 Netlify Function                  | —       |
| Admin (server)   | firebase-admin                      | 13.10   |
| AI               | @anthropic-ai/sdk                   | 0.109   |
| Maps             | mapbox-gl + Geocoding v6 REST       | mapbox-gl 3.25 |

Dev-only: `@vitejs/plugin-react`, `@firebase/rules-unit-testing`.

---

## One-time setup (do these yourself)

### 1. Firebase (free Spark plan — no billing account)
1. https://console.firebase.google.com → **Add project** (keep the free Spark plan).
2. **Build → Authentication → Get started** → enable **Google** and
   **Email/Password** sign-in providers.
3. **Build → Firestore Database → Create database** → *Production mode* → pick a region.
4. **Publish the security rules** (one of):
   - Console: **Firestore → Rules**, paste the contents of
     [`firestore.rules`](firestore.rules), **Publish**; or
   - CLI: `npx firebase-tools login` → `npx firebase-tools use <project-id>` →
     `npx firebase-tools deploy --only firestore:rules`.
5. **Project settings → General → Your apps →** register a **Web app** (`</>`),
   copy the config into `.env` (the `VITE_FIREBASE_*` values).
6. **Project settings → Service accounts → Generate new private key.** Download the
   JSON — this is `FIREBASE_SERVICE_ACCOUNT` (server-only; never commit it).
7. **Authentication → Settings → Authorized domains:** `localhost` is there by
   default; add your Netlify domain after deploy.

### 2. Mapbox
1. https://account.mapbox.com → sign up. *(Mapbox may ask for a credit card to
   create the account; the free tier covers this app — see “Costs” below.)*
2. Copy the **default public token** (`pk.…`) into `.env` as `VITE_MAPBOX_TOKEN`.
   Optionally create a URL-restricted token for production.

### 3. Anthropic
1. https://console.anthropic.com → **API keys → Create key** → `ANTHROPIC_API_KEY`.
2. Add prepaid credits (pay-as-you-go; no subscription).

### 4. Environment variables
Copy `.env.example` → `.env` and fill it in. `VITE_*` are client values; the
Anthropic key + service-account JSON are server-only and used when running the
function locally.

For **production**, set these in **Netlify → Site settings → Environment variables**:
`ANTHROPIC_API_KEY`, `FIREBASE_SERVICE_ACCOUNT`, optionally `RECAP_MODEL`, and all
six `VITE_FIREBASE_*` plus `VITE_MAPBOX_TOKEN` (the `VITE_*` ones are needed at
build time).

---

## Run locally

```bash
npm install

# UI only (fast; no serverless function):
npm run dev            # http://localhost:5173

# Full slice INCLUDING the recap function (needs .env with the server vars):
npm run netlify:dev    # http://localhost:8888  (Netlify CLI fetched via npx)
```

Use `netlify:dev` to exercise the “Test AI recap” button end to end — plain
`vite dev` doesn’t run the serverless function.

---

## Test

```bash
npm run selftest    # pure logic: address dedupe + cost math (no creds needed)
npm run test:rules  # isolation proof vs. the Firestore emulator (needs Java/JDK)
```

`npm run test:rules` loads the real `firestore.rules` and asserts that agent B
cannot read/write agent A’s data and that no agent can read `usage_log`. It needs
a JDK installed (the emulator is Java-based); the emulator itself is fetched
automatically via `npx firebase-tools`.

**Manual two-account isolation check:**
1. Sign in as account A, create a client and add a property.
2. Sign out, sign in as account B (a different email).
3. Account B’s client list is empty — it cannot see A’s data.
4. (Optional, in DevTools console as B) a direct read of A’s doc returns
   `Missing or insufficient permissions`.

---

## Deploy

1. Push to GitHub.
2. Netlify → **Add new site → Import from Git** → build command `npm run build`,
   publish directory `dist` (functions auto-detected in `netlify/functions`).
3. Add the environment variables (above).
4. Deploy. Add the Netlify domain to Firebase **Authorized domains**.

---

## Costs / free-tier notes

- **Firebase Spark, Netlify Starter:** free, no subscription.
- **Mapbox:** free tier covers this app; **a credit card may be required to
  create the account** (no subscription, no charge within free limits).
- **Anthropic:** pay-as-you-go prepaid credits — the only intended spend. Each
  recap logs its exact token cost to `usage_log`.

---

## What’s next (Phase 2)
Visits + Stops UI, the post-showing rating/note loop, Web Speech voice notes on
Stops, Mapbox Optimization API for tour routing, Mapbox GL map rendering, and
CSV import (reusing `normalizeAddress` → `findOrCreateProperty`).
