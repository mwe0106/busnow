# BusNow app

React Native (Expo SDK 58) + TypeScript. Routes live in `src/app/` (Expo Router).

| Path | Content |
|---|---|
| `src/app/index.tsx` | Route search |
| `src/app/routes/[routeId].tsx` | Route detail (stop list + live buses: in progress) |
| `src/api/` | Typed client. `schema.d.ts` is generated from `../contract/openapi.json` (`npm run gen:api`) |
| `src/i18n/` | ko / en / ja / zh. Every language must have the same keys and placeholders (tested) |

```bash
cp .env.example .env          # EXPO_PUBLIC_API_BASE_URL — the server (see ../server)
npm install
npm run typecheck && npm run lint && npm test
npx expo run:android          # development build (native modules are used, so not Expo Go)
```
