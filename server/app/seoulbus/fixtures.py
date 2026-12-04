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


def fixture_name(operation: str, params: dict[str, str]) -> str:
    parts = [operation.replace("/", "__")]
    parts += [f"{k}-{v}" for k, v in sorted(params.items())]
    return re.sub(r"[^0-9A-Za-z_.-]", "_", "__".join(parts)) + ".json"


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
