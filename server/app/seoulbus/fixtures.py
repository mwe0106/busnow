"""Record / replay store for raw upstream responses.

Fixtures keep development and tests off the daily quota, and keep the demo alive when the quota is
spent. The service key is never part of a fixture: only the operation and its other parameters.
"""

import json
import re
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Recorded:
    status: int
    body: str


SAFE_VALUE = re.compile(r"^[0-9A-Za-z_.-]*$")


def _encode(value: str) -> str:
    """Safe ASCII values as they are; anything else as %XX per UTF-8 byte (reversible).

    Encoded values always contain '%' and safe ones never do, so two different values can never
    share a file name (the old scheme turned every non-ASCII character into '_': 강남역 -> ___).
    """
    if SAFE_VALUE.fullmatch(value):
        return value
    return "".join(
        chr(b) if SAFE_VALUE.fullmatch(chr(b)) else f"%{b:02X}" for b in value.encode("utf-8")
    )


def fixture_name(operation: str, params: dict[str, str]) -> str:
    parts = [_encode(operation.replace("/", "__"))]
    parts += [f"{_encode(k)}-{_encode(v)}" for k, v in sorted(params.items())]
    return "__".join(parts) + ".json"


class FixtureStore:
    def __init__(self, directory: Path) -> None:
        self._dir = directory

    def path(self, operation: str, params: dict[str, str]) -> Path:
        return self._dir / fixture_name(operation, params)

    def load(self, operation: str, params: dict[str, str]) -> Recorded | None:
        file = self.path(operation, params)
        if not file.exists():
            return None
        data = json.loads(file.read_text(encoding="utf-8"))
        return Recorded(status=int(data["status"]), body=str(data["body"]))

    def save(self, operation: str, params: dict[str, str], status: int, body: str) -> None:
        self._dir.mkdir(parents=True, exist_ok=True)
        data = {"operation": operation, "params": params, "status": status, "body": body}
        self.path(operation, params).write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
