"""Regenerate dummy_before_stops.json. Run ONLY against the pre-stop-search dummy code.

The file pins the realtime values (buses, arrivals) and static stop/route data of the dummy dataset
as they were before the stop search round (docs/02 §10-6-6). tests/test_dummy_golden.py asserts the
current code still matches, except for the documented static changes.

    uv run python tests/golden/make_dummy_golden.py
"""

import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.clock import KST  # noqa: E402
from app.sources.dummy import simulation  # noqa: E402
from app.sources.dummy.network import build_network  # noqa: E402

TIMES = {
    "08:10": datetime(2026, 12, 3, 8, 10, tzinfo=KST),
    "00:30": datetime(2026, 12, 3, 0, 30, tzinfo=KST),
    "23:33": datetime(2026, 12, 3, 23, 33, tzinfo=KST),
}
OUT = Path(__file__).with_name("dummy_before_stops.json")


def dump(model):
    return None if model is None else model.model_dump(mode="json")


def main() -> None:
    networks = build_network()
    realtime: dict = {}
    for label, at in TIMES.items():
        e = int(at.timestamp())
        per_route = {}
        for route_id, network in sorted(networks.items()):
            per_route[route_id] = {
                "service_status": simulation.service_status(network, e).value,
                "buses": [dump(b) for b in simulation.buses_at(network, e)],
                "arrivals": [
                    [dump(a) for a in simulation.arrivals_at(network, seq, e)]
                    for seq in range(1, network.stop_count + 1)
                ],
            }
        realtime[label] = per_route
    static = {
        route_id: {
            "summary": dump(network.summary()),
            "stops": [dump(s) for s in network.api_stops()],
            "path": [dump(p) for p in network.path_points()],
        }
        for route_id, network in sorted(networks.items())
    }
    OUT.write_text(
        json.dumps({"realtime": realtime, "static": static}, ensure_ascii=False, sort_keys=True)
        + "\n",
        encoding="utf-8",
    )
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
