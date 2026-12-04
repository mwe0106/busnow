"""Write the OpenAPI document to contract/openapi.json (the app generates its TS types from it).

CI runs this and fails if the committed file differs, so the contract never drifts from the code.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.main import create_app  # noqa: E402

target = ROOT.parent / "contract" / "openapi.json"
target.parent.mkdir(exist_ok=True)
target.write_text(
    json.dumps(create_app().openapi(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print(f"wrote {target.relative_to(ROOT.parent)}")
