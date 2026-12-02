"""Verification stage: the whole dummy dataset as served over HTTP (06 SEC-06, SEC-23, AC-NF-4).

Every route of the catalog is fetched (detail, path, buses, a sample of arrivals) at several
times of day; the serialized responses are scanned for secret-like strings and personal data.
"""

import json
import re
from datetime import datetime

import httpx

from app.clock import KST, FixedClock
from app.config import Mode, Settings
from app.main import create_app
from app.sources.dummy.catalog import ROUTE_ID_BASE, ROUTES

SECRET_PATTERNS = [
    re.compile(r"serviceKey=[A-Za-z0-9%+/=]{20,}", re.I),
    re.compile(r"[A-Za-z0-9+/]{80,}={0,2}"),
    re.compile(r"AIza[0-9A-Za-z_-]{35}"),
    re.compile(r"-----BEGIN ([A-Z]+ )?PRIVATE KEY-----"),
    re.compile(r'"private_key(_id)?"\s*:'),
    re.compile(r"gh[pousr]_[A-Za-z0-9]{36}"),
    re.compile(r"(api[_-]?key|secret|token|passw(or)?d|service_key)\s*[:=]", re.I),
]
PHONE = re.compile(r"01[016789]-?\d{3,4}-?\d{4}")
RRN = re.compile(r"\d{6}-[1-4]\d{6}")  # resident registration number shape
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
PLATE = re.compile(r"^서울7\d사\d{4}$")
TIMES = ["2026-12-03T08:10:00", "2026-12-03T13:00:00", "2026-12-03T23:50:00", "2026-12-04T00:30:00"]


async def dataset_dump() -> tuple[str, list[str]]:
    texts: list[str] = []
    plates: list[str] = []
    for at in TIMES:
        clock = FixedClock(datetime.fromisoformat(at).replace(tzinfo=KST))
        app = create_app(Settings(mode=Mode.DUMMY, alert_tick_s=0), clock=clock)
        transport = httpx.ASGITransport(app=app)
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(transport=transport, base_url="http://t") as api,
        ):
            texts.append((await api.get("/health")).text)
            for i in range(1, len(ROUTES) + 1):
                rid = str(ROUTE_ID_BASE + i)
                detail = await api.get(f"/routes/{rid}")
                texts.append(detail.text)
                if detail.status_code != 200:
                    continue
                texts.append((await api.get(f"/routes/{rid}/path")).text)
                buses = await api.get(f"/routes/{rid}/buses")
                texts.append(buses.text)
                if buses.status_code == 200:
                    plates += [b["plate_no"] for b in buses.json()["buses"] if b["plate_no"]]
                for stop in detail.json()["stops"][::7]:
                    arrivals = await api.get(
                        f"/routes/{rid}/stops/{stop['id']}/arrivals", params={"seq": stop["seq"]}
                    )
                    texts.append(arrivals.text)
                    if arrivals.status_code == 200:
                        for key in ("first", "second"):
                            a = arrivals.json()[key]
                            if a and a["plate_no"]:
                                plates.append(a["plate_no"])
    return "\n".join(texts), plates


async def test_no_secret_like_strings__SEC06_ACNF4():
    dump, _ = await dataset_dump()
    assert len(dump) > 100_000  # the scan really covered the dataset
    for pattern in SECRET_PATTERNS:
        assert not pattern.search(dump), pattern.pattern


async def test_fake_plates_and_no_personal_data__SEC23():
    dump, plates = await dataset_dump()
    assert len(plates) > 50
    assert all(PLATE.match(p) for p in plates), [p for p in plates if not PLATE.match(p)][:5]
    for pattern in (PHONE, RRN, EMAIL):
        assert not pattern.search(dump), pattern.pattern


def test_fixtures_dir_has_no_secrets__SEC06():
    for path in Settings().fixture_dir.glob("*.json"):
        text = path.read_text(encoding="utf-8")
        assert "serviceKey=" not in text.replace("serviceKey=[redacted]", ""), path.name
        for pattern in SECRET_PATTERNS[2:6]:
            assert not pattern.search(text), (path.name, pattern.pattern)
        json.loads(text)
