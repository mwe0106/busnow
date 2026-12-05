# BusNow app

React Native (Expo SDK 58) + TypeScript. Design and decisions: [`../docs/05_프론트엔드.md`](../docs/05_프론트엔드.md).

| Path | Content |
|---|---|
| `src/app/` | Expo Router routes — assembly only (`index` S01, `routes/[routeId]` S02, `routes/[routeId]/stops/[stopId]` S03, `stops/[stopId]` S08, `settings/*` S04·S06·S07) |
| `src/features/<feature>/` | Screens, hooks and components per feature: `search` (routes / stops tabs), `favorites` (routes and stops), `route-detail`, `route-map`, `stop-arrivals`, `stop-board` (S08), `alerts`, `settings`, `app` (startup) |
| `src/api/` | Typed client (`client.ts`), TanStack Query hooks, `makeQueryClient()`. `schema.d.ts` is generated from `../contract/openapi.json` (`npm run gen:api`) |
| `src/components/` | Shared UI (`AppText`, `Button`, badges, `StateView`, banner, bottom sheet, snackbar, …) |
| `src/constants/` | Design tokens (`theme.ts`), timing constants (`config.ts`), input rules shared with the server (`validation.ts`) |
| `src/lib/` | Wrappers for native modules (storage, SecureStore, device id, NetInfo, AppState), clock, deep-link parsing |
| `src/i18n/` | ko / en / ja / zh. Every language must have the same keys and placeholders (tested) |

```bash
cp .env.example .env          # EXPO_PUBLIC_API_BASE_URL — the server (see ../server)
npm install
npm run typecheck && npm run lint && npm test
npx expo run:android          # development build (native modules are used, so not Expo Go)
```

## Server and data

- The app shows whatever the server serves. With the server in `dummy` mode (default) every screen works
  without any API key, and a **"Demo data"** badge is shown (`/health.mode` = `dummy` or `replay`).
- Demo values (server started with `BUSNOW_DUMMY_NOW=2026-12-03T08:10:00+09:00 BUSNOW_DUMMY_CLOCK=frozen`):
  472 (`990000001`) stop seq 30 (`991000034`) → first bus in 254 s. Error demo routes can be opened by deep link:
  `busnow://routes/990000011` (service unavailable), `990000012` (quota), `990000013` (fails 1 in 4 refreshes),
  `990000099` (not found).
- **Release builds accept `https://` only** (loopback / private-network `http://` included — Android blocks
  clear text in release builds). Otherwise no request is sent and the app shows a configuration error
  (`src/lib/http-guard.ts`). Host the demo server on HTTPS; to check against a local dummy server use a
  development build: `EXPO_PUBLIC_API_BASE_URL=http://192.168.x.x:8000 npx expo run:android`.

## Stop lookup (S01 stops tab, S08)

- S01 has a `Routes | Stops` tab (remembered). The Stops tab searches by stop name (2+ characters) or the
  exact 5-digit stop number on the sign (`GET /stops?q=`); 1–4 digits send nothing and offer "Find route …".
- S08 `/stops/{stopId}` shows every route at the stop from **one** request per 15 s
  (`GET /stops/{id}/arrivals`, `?ars_id=` hint added when the stop number is known). Rows keep the server's
  order; tap a row → route detail at that stop, bell → the same arrival-alert sheet as S03.
- Favorite stops (20) and recent stops (10) are stored locally and shown on the Stops tab without any request.
- Demo stops (dummy server): `991000001` 서울역버스환승센터 (90001, 4 routes), `991000013` 강남역 (90013),
  `991000247` 종로3가 (start the server with `BUSNOW_DUMMY_NOW=2026-12-03T23:33:00+09:00 BUSNOW_DUMMY_CLOCK=frozen`:
  last bus, night route and suspended route together), `991000022` 공덕역 (one route fails), `991000900` (no routes),
  `991000998` / `991000999` (whole board fails). Deep link: `busnow://stops/991000247`.

## Notifications (V1)

Arrival alerts are registered on the server (`POST /alerts`), which decides when they fire. The app shows
**local** notifications (expo-notifications): one scheduled at registration time, re-synced every 15 s while
the home or stop screen is open (the stop board only while that stop has an alert), and shown immediately when the server reports `triggered` (one per alert id).
Known limit: while the app is in the background the scheduled time is not corrected if the bus is delayed —
remote push (FCM) in V2 fixes this; the seam is `src/features/alerts/push-registrar.ts`.

## Tests

`npm test` runs offline (fetch, AsyncStorage, SecureStore, NetInfo and notifications are mocked in
`jest.setup.ts`). Test names carry the acceptance-criteria ids from `docs/06_테스트계획.md` (e.g. `[AC-02-2]`).
Helpers live in `src/test-utils/`.
