"""Record real upstream responses into server/fixtures/ for replay mode and tests.

Runs in GitHub Actions (workflow "record-fixtures") so the service key stays in repository secrets.
Each run costs roughly 6 + 3 calls per route; well inside the 1,000/day/operation dev quota.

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


async def record_route(client: SeoulBusClient, name: str) -> str:
    found = await client.items("busRouteInfo/getBusRouteList", strSrch=name)
    exact = [r for r in found if normalize.text(r, "busRouteNm") == name]
    if not exact:
        return f"{name}: no exact match among {len(found)} results"
    route_id = normalize.text(exact[0], "busRouteId") or ""

    await client.items("busRouteInfo/getRouteInfoItem", busRouteId=route_id)
    stations = await client.items("busRouteInfo/getStaionsByRouteList", busRouteId=route_id)
    await client.items("busRouteInfo/getRoutePathList", busRouteId=route_id)
    positions = await client.items("buspos/getBusPosByRtidList", busRouteId=route_id)

    # Arrivals at stops a couple of stops ahead of running buses, so the fixture has real ETAs.
    by_seq = {normalize.integer(s, "seq"): s for s in stations}
    targets: list[int] = []
    for bus in positions:
        seq = (normalize.integer(bus, "sectOrd") or 0) + 2
        if seq in by_seq and seq not in targets:
            targets.append(seq)
        if len(targets) == ARRIVAL_STOPS_PER_ROUTE:
            break
    for seq in targets or [1]:
        station = by_seq.get(seq) or stations[0]
        await client.items(
            "arrive/getArrInfoByRouteList",
            stId=normalize.text(station, "station") or "",
            busRouteId=route_id,
            ord=str(seq),
        )
    return (
        f"{name}: route {route_id}, {len(stations)} stops, {len(positions)} buses, "
        f"arrivals at seq {targets or [1]}"
    )


async def main(names: list[str]) -> int:
    settings = Settings(mode=Mode.RECORD)
    failures = 0
    async with httpx.AsyncClient() as http:
        client = SeoulBusClient(settings, http)
        for name in names:
            try:
                print(await record_route(client, name))
            except ApiError as exc:
                failures += 1
                print(f"{name}: {exc.code} {exc.message}")
        print(f"upstream calls: {client.usage.snapshot()}")
    return 1 if failures == len(names) else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main(sys.argv[1:] or ["472", "143", "6411"])))
