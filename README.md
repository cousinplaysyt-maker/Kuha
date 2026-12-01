# Kuha

Kuha is a responsive network-information and community-contribution app. It includes a React/Vite frontend and a small Node.js API backed by SQLite.

## Run locally

Use Node.js 22.13 or newer (the API uses Node's built-in SQLite module). Start the API and frontend in separate terminals:

```sh
npm install
npm run api
npm run dev
```

For a production-style local run:

```sh
npm run build
npm start
```

The API listens on port `4174` by default. Configure `PORT`, `KUHA_DB_PATH`, and (when behind a TLS reverse proxy) `KUHA_PUBLIC_ORIGIN` as needed. SQLite data is stored in the ignored `data/` directory by default. Keep the API and frontend same-origin in production; the API does not enable cross-origin credentialed requests. `VITE_API_BASE_URL` is optional and defaults to same-origin `/api`; set it to `disabled` only to deliberately disable API-backed features.

Accounts use server-side password hashes and revocable `HttpOnly` session cookies. Contributions are stored in SQLite and associated with the authenticated account. The frontend does not persist authentication state or submitted contributions in local storage; only preferences and an unsubmitted scan are stored locally.

## Browser measurement limits

The scan reads `navigator.onLine`, requests optional browser geolocation, and snapshots the Network Information API when the browser exposes it (`effectiveType`, estimated `downlink`, and estimated `rtt`). Network Information API support differs by browser and its values are estimates. Browser geolocation requires permission and a secure context (HTTPS, or localhost).

Standard web pages cannot read cellular RSRP/RSRQ/SINR, identify the active SIM/carrier, select a carrier, or enable/disable the device's radio connection. Kuha does not fabricate those values and cannot provide a Connect/Disconnect control for a modem. Accurate radio scanning requires a native Android/iOS application or a device/vendor API that grants those capabilities and permissions. This frontend reports the browser's online/offline state only; it cannot guarantee internet reachability.

## API

The included API provides:

| Method and path | Expected behavior |
| --- | --- |
| `GET /api/auth/session` | Return `{ "user": { "id", "name", "email" } }`; return `{ "user": null }` when signed out. |
| `POST /api/auth/register` | Accept `{ "name", "email", "password" }`; create an account and return `{ "user": ... }`. |
| `POST /api/auth/login` | Accept `{ "email", "password" }`; authenticate and return `{ "user": ... }`. |
| `POST /api/auth/logout` | Invalidate the session and return `204`. |
| `PATCH /api/account` | Update the account name; optionally verify `currentPassword` and replace it with `newPassword`. |
| `GET /api/contributions` | Return `{ "contributions": [...] }` for the authenticated user. |
| `POST /api/contributions` | Validate and save the submitted measurement for the authenticated user; return `{ "contribution": ... }`. |
| `DELETE /api/contributions` | Delete only the authenticated user's contributions and return `204`. |
| `GET /api/map/contributions` | Return public map-safe records as `{ "contributions": [...] }`; never include account identifiers or private profile data. |

Contribution records contain a client-generated measurement ID, capture timestamp, the user's selected carrier and environment, browser-reported network fields, and optionally rounded coordinates. The API validates inputs, enforces ownership, prevents duplicate submissions with a database uniqueness constraint, and only returns map-safe fields from the public map endpoint.

The API uses scrypt password hashes, per-IP authentication rate limiting, normalized email addresses, expiring server-side sessions, and origin-checked state-changing requests. Production deployments must terminate TLS, set `NODE_ENV=production` (to enable `Secure` cookies), and set `KUHA_PUBLIC_ORIGIN` to the public HTTPS origin when TLS terminates at a reverse proxy. Do not expose the SQLite file or database directory publicly.
