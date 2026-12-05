# BusNow server

FastAPI service between the BusNow app and bus data. V1 runs on a **deterministic dummy dataset**
(no keys, no outbound calls); the same API can be switched to the Seoul city bus open API
(`ws.bus.go.kr`) by changing only the data source. Design doc: `../docs/04_백엔드.md`.
Contract: `../contract/openapi.json` (generated, never edit by hand).

## Layout

```
app/
  main.py            create_app(): wiring, middleware, error handlers, routers, alert loop
  config.py          Settings (BUSNOW_* environment variables)
  clock.py           Clock, SystemClock, ShiftedClock, FixedClock (tests)
  routers/           HTTP only: meta (/health), routes, stops, alerts
  service.py         BusService: cache policy, search ordering
  stopboard.py       stop rules shared by both sources: natural route order, search order,
                     direction, route summary, board order / 80-row cap / whole-failure check
  alerts/            AlertStore (memory), AlertService (checks, evaluation), Notifier/LogNotifier
  sources/
    base.py          BusDataSource protocol
    dummy/           catalog (tables) -> network (static stops/paths) -> simulation (time -> state)
                     stops.py: stop index (search, board rows)
    seoul.py         SeoulBusSource: wraps seoulbus/ (client, fixtures, normalize)
    stop_directory.py  real data: stId -> arsId memory for the stop board
  middleware.py      413 body limit (actual bytes), dummy warm-up / delay
  error_handlers.py  every 4xx/5xx -> {"code", "message"}
  log_safety.py      masks device_id and serviceKey in logs (incl. uvicorn access log)
```

Request flow: router → `BusService` / `AlertService` → `BusDataSource` (dummy or Seoul) → normalize.

## Endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | mode, upstream call counts, `server_time` |
| GET | `/routes?q=472` | partial match, exact name first, max 50 |
| GET | `/routes/{route_id}` | route + stops |
| GET | `/routes/{route_id}/path` | polyline |
| GET | `/routes/{route_id}/buses` | realtime positions + `service_status` |
| GET | `/routes/{route_id}/stops/{stop_id}/arrivals?seq=` | first/second arrival + `service_status` |
| GET | `/stops?q=` | stop name (2+ chars, spaces ignored) or 5-digit stop number (exact), max 30 |
| GET | `/stops/{stop_id}/arrivals[?ars_id=]` | stop board: every route at the stop, one request per 15 s; per-route `status: error` rows |
| POST | `/alerts` | register an arrival alert (201, `Location`) |
| GET | `/alerts?device_id=` | this device's alerts (evaluated on read) |
| GET | `/alerts/{alert_id}?device_id=` | one alert |
| DELETE | `/alerts/{alert_id}?device_id=` | cancel (204, idempotent) |

Errors are always `{"code", "message"}`: `NOT_FOUND`, `VALIDATION_ERROR`, `PAYLOAD_TOO_LARGE`,
`METHOD_NOT_ALLOWED`, `ALERT_TOO_SOON`, `ALERT_NOT_IN_SERVICE`, `ALERT_LIMIT`, `ALERT_DUPLICATE`,
`ALERT_CAPACITY`, `UPSTREAM_AUTH`, `UPSTREAM_UNAVAILABLE`, `UPSTREAM_QUOTA`, `REPLAY_MISS`,
`INTERNAL`.

## Modes (`BUSNOW_MODE`)

| Mode | Behaviour |
|---|---|
| `dummy` (default) | Generated data, pure function of the clock. 13 routes (`990000001`–`990000013`), incl. error routes `990000011` (502), `990000012` (503), `990000013` (502 in 1 of 4 15-second slots). Stop demo ids: `991000001` (4 routes), `991000247` (running + night + suspended), `991000022` / `991000028` (error rows), `991000363` (whole board fails in E03's failing slot), `991000900` (no routes), `991000998` (502), `991000999` (503). |
| `live` | Calls the public API with `BUSNOW_SERVICE_KEY`. Responses cached (15 s realtime, 24 h static, 5 min for not-found and empty searches) with single-flight. A per-operation daily budget stops upstream calls before the shared quota runs out (see below). |
| `record` | Like live, and saves each response to `fixtures/` (never the key). |
| `replay` | Serves `fixtures/` only. |

Fixtures are recorded by the `record-fixtures` GitHub Actions workflow (key from the
`DATA_GO_KR_SERVICE_KEY` repository secret) via `scripts/record_fixtures.py`. File names keep safe
ASCII parameter values as they are and percent-encode anything else per UTF-8 byte
(`stSrch-%EA%B0%95%EB%82%A8%EC%97%AD` = 강남역), so different queries never share a file.

Stop board in real data needs the stop number (`arsId`): the server remembers it from earlier
search / route-detail / board answers for a day; otherwise the app's `ars_id` hint is used, and
without either the board is 404. Every `getStationByUid` answer also records which stops own that
stop number, so a hint naming another stop is answered 404 without another upstream call.

Upstream quota guard (live/record): the dev account allows ~1,000 calls per operation per day,
shared by every user. Once an operation has made `BUSNOW_UPSTREAM_DAILY_BUDGET` calls today (KST),
or search calls on it (route search, stop name / number search) have made
`BUSNOW_UPSTREAM_SEARCH_BUDGET`, the server stops calling it and answers 503 `UPSTREAM_QUOTA`;
answers already cached keep being served. The count is the one `/health` shows in
`upstream_calls` and lives in process memory (a restart starts from zero). See docs/04 §14.

`tests/golden/dummy_before_stops.json` pins dummy buses and arrivals from before the stop search
round; do not regenerate it (see `tests/test_dummy_golden.py`).

## Settings

| Variable | Default | |
|---|---|---|
| `BUSNOW_MODE` | `dummy` | see above |
| `BUSNOW_SERVICE_KEY` | empty | live/record only; environment only, never in code or logs |
| `BUSNOW_DUMMY_NOW` | unset | dummy clock start, e.g. `2026-12-03T08:10:00+09:00` |
| `BUSNOW_DUMMY_CLOCK` | `flow` | `flow` (advances in real time) or `frozen` |
| `BUSNOW_DUMMY_WARMUP_S` | 0 | delay responses until N s after startup (0–120) |
| `BUSNOW_DUMMY_DELAY_MS` | 0 | extra delay per response (0–10000) |
| `BUSNOW_ALERT_TICK_S` | 30 | alert evaluation period, 0 disables |
| `BUSNOW_ALERT_TTL_MIN` | 30 | alert lifetime |
| `BUSNOW_ALERT_MAX_ACTIVE_PER_DEVICE` | 5 | |
| `BUSNOW_ALERT_MAX_STORED` | 10000 | |
| `BUSNOW_ALERT_RETENTION_H` | 24 | ended alerts are deleted after this |
| `BUSNOW_MAX_BODY_BYTES` | 1024 | request body limit |
| `BUSNOW_TTL_REALTIME_S` / `BUSNOW_TTL_STATIC_S` | 15 / 86400 | cache TTLs |
| `BUSNOW_TTL_NEGATIVE_S` | 300 | cache TTL for not-found answers and empty search results |
| `BUSNOW_CACHE_MAX_ENTRIES` | 1000 | response cache size; least recently used entries are dropped first |
| `BUSNOW_UPSTREAM_DAILY_BUDGET` | 900 | live/record: upstream calls per operation per KST day, then 503 `UPSTREAM_QUOTA` |
| `BUSNOW_UPSTREAM_SEARCH_BUDGET` | 300 | live/record: of those, calls made for searches per operation per day |
| `BUSNOW_UPSTREAM_BASE_URL`, `BUSNOW_UPSTREAM_TIMEOUT_S`, `BUSNOW_FIXTURE_DIR`, `BUSNOW_DAILY_QUOTA_PER_OPERATION` | | real data |

Alerts live in process memory and vanish on restart. No CORS middleware (the client is a native
app); `/docs` and `/openapi.json` are public (they only describe the public contract).

## Run

```bash
cd server
uv sync
uv run uvicorn app.main:app --reload                                   # dummy, real time
BUSNOW_DUMMY_NOW=2026-12-03T08:10:00+09:00 uv run uvicorn app.main:app   # reproducible demo time
BUSNOW_DUMMY_WARMUP_S=40 uv run uvicorn app.main:app                     # cold-start demo
uv run ruff check . && uv run ruff format --check . && uv run pytest -q
uv run python scripts/export_openapi.py        # after changing schemas or routes
```

Data: 서울특별시 버스 노선·위치·도착·정류소 정보 (data.go.kr), 공공누리 제1유형(출처표시).
Dummy mode data is generated: stop ids, ARS numbers and plate numbers are fake.
