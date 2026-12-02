# BusNow server

FastAPI service between the BusNow app and the Seoul city bus open API (`ws.bus.go.kr`).

Why a server at all: the data.go.kr developer account allows about **1,000 calls per operation per
day**. A single route polled every 15 seconds would use 240 calls an hour, so the app never calls the
public API directly. The server holds the key, caches responses (15 s for realtime data, 24 h for
routes and stops), collapses concurrent requests for the same key into one upstream call, and
normalizes upstream fields into a stable schema (`../contract/openapi.json`).

## Endpoints

| Method | Path | Upstream operation | Cache |
|---|---|---|---|
| GET | `/routes?q=472` | `busRouteInfo/getBusRouteList` | 24 h |
| GET | `/routes/{routeId}` | `getRouteInfoItem` + `getStaionsByRouteList` | 24 h |
| GET | `/routes/{routeId}/path` | `getRoutePathList` | 24 h |
| GET | `/routes/{routeId}/buses` | `buspos/getBusPosByRtidList` | 15 s |
| GET | `/routes/{routeId}/stops/{stopId}/arrivals?seq=` | `arrive/getArrInfoByRouteList` | 15 s |
| GET | `/health` | — (mode and today's upstream call counts) | — |

Errors use `{"code", "message"}` with stable codes: `NOT_FOUND`, `UPSTREAM_AUTH`, `UPSTREAM_QUOTA`,
`UPSTREAM_UNAVAILABLE`, `REPLAY_MISS`.

## Modes

| `BUSNOW_MODE` | Behaviour |
|---|---|
| `replay` (default) | Serve recorded responses from `fixtures/` only. No key needed. |
| `live` | Call the public API. Default inside the Docker image. |
| `record` | Call the public API and save each response to `fixtures/`. |

Fixtures are recorded by the `record-fixtures` GitHub Actions workflow, which reads the key from the
`DATA_GO_KR_SERVICE_KEY` repository secret. Fixtures contain only the operation name and its
parameters, never the key.

## Run

```bash
cd server
uv sync
uv run uvicorn app.main:app --reload          # replay mode
uv run pytest
uv run python scripts/export_openapi.py        # after changing schemas or routes
```

Data: 서울특별시 버스 노선·위치·도착·정류소 정보 (data.go.kr), 공공누리 제1유형(출처표시).
