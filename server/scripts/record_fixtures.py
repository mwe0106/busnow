"""Record real upstream responses into server/fixtures/ for replay mode and tests.

Runs in GitHub Actions (workflow "record-fixtures") so the service key stays in repository secrets.
Each run costs roughly 6 + 3 calls per route plus 3 stop calls; well inside the
1,000/day/operation dev quota. Fixture file names percent-encode non-ASCII parameter values
(app/seoulbus/fixtures.py), so Hangul queries never overwrite each other.

    BUSNOW_SERVICE_KEY=... uv run python scripts/record_fixtures.py 472 143 6411
"""

import asyncio
import sys
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import Mode, Settings  # noqa: E402
from app.errors import ApiError  # noqa: E402
from app.seoulbus import normalize  # noqa: E402
from app.seoulbus.client import SeoulBusClient  # noqa: E402

ARRIVAL_STOPS_PER_ROUTE = 3


async def attempt(client: SeoulBusClient, report: dict[str, str], operation: str, **params: str):
    """Call one operation and record the outcome instead of aborting the run."""
    try:
        items = await client.items(operation, **params)
    except ApiError as exc:
        report.setdefault(operation, f"FAIL {exc.code}")
        return []
    report[operation] = "ok"
    return items


async def record_route(client: SeoulBusClient, name: str, report: dict[str, str]) -> str:
    found = await attempt(client, report, "busRouteInfo/getBusRouteList", strSrch=name)
    exact = [r for r in found if normalize.text(r, "busRouteNm") == name]
    if not exact:
        return f"{name}: no exact match among {len(found)} results"
    route_id = normalize.text(exact[0], "busRouteId") or ""

    await attempt(client, report, "busRouteInfo/getRouteInfo", busRouteId=route_id)
    stations = await attempt(client, report, "busRouteInfo/getStaionByRoute", busRouteId=route_id)
    await attempt(client, report, "busRouteInfo/getRoutePath", busRouteId=route_id)
    positions = await attempt(client, report, "buspos/getBusPosByRtid", busRouteId=route_id)

    # Arrivals at stops a couple of stops ahead of running buses, so the fixture has real ETAs.
    by_seq = {normalize.integer(s, "seq"): s for s in stations}
    targets: list[int] = []
    for bus in positions:
        seq = (normalize.integer(bus, "sectOrd") or 0) + 2
        if seq in by_seq and seq not in targets:
            targets.append(seq)
        if len(targets) == ARRIVAL_STOPS_PER_ROUTE:
            break
    if stations:
        for seq in targets or [1]:
            station = by_seq.get(seq) or stations[0]
            await attempt(
                client,
                report,
                "arrive/getArrInfoByRoute",
                stId=normalize.text(station, "station") or "",
                busRouteId=route_id,
                ord=str(seq),
            )
    return (
        f"{name}: route {route_id}, {len(stations)} stops, {len(positions)} buses, "
        f"arrivals at seq {targets or [1]}"
    )


# Stop-centric operations (docs/02 §10-7, docs/04 §13-6). Paths confirmed by a recording on
# 2026-12-04. The server sends stSrch without spaces, so the query here has none either.
# getRouteByStation is not used by the server yet; it is recorded for reference only.
STOP_NAME_QUERY = "강남역"


async def record_stops(client: SeoulBusClient, report: dict[str, str]) -> str:
    named = await attempt(client, report, "stationinfo/getStationByName", stSrch=STOP_NAME_QUERY)
    ars = next((normalize.text(s, "arsId") for s in named if normalize.text(s, "arsId")), None)
    if ars is None:
        stations = await attempt(
            client, report, "busRouteInfo/getStaionByRoute", busRouteId="100100075"
        )
        ars = next(
            (normalize.text(s, "arsId") for s in stations if normalize.text(s, "arsId")), None
        )
    if ars is None:
        return f"stops: no ARS found ({len(named)} name results)"
    board = await attempt(client, report, "stationinfo/getStationByUid", arsId=ars)
    routes = await attempt(client, report, "stationinfo/getRouteByStation", arsId=ars)
    return (
        f"stops: '{STOP_NAME_QUERY}' {len(named)} results, ARS {ars}: "
        f"{len(board)} arrival rows, {len(routes)} routes"
    )


async def main(names: list[str]) -> int:
    settings = Settings(mode=Mode.RECORD)
    report: dict[str, str] = {}
    async with httpx.AsyncClient() as http:
        client = SeoulBusClient(settings, http)
        for name in names:
            print(await record_route(client, name, report))
        print(await record_stops(client, report))
        print(f"upstream calls: {client.usage.snapshot()}")
    print("operations:")
    for operation, outcome in report.items():
        print(f"  {outcome:<22} {operation}")
    return 0 if all(v == "ok" for v in report.values()) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main(sys.argv[1:] or ["472", "143", "6411"])))
