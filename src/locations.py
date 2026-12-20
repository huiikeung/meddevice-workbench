"""User-owned storage is independent of the installed plugin version."""

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if sys.platform == "darwin":
    base = Path.home() / "Library/Application Support/MedDeviceWorkbench"
else:
    base = (
        Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local/share"))
        / "meddevice-workbench"
    )
# Existing installations keep their existing data directory.
previous = base.with_name(
    "MedDeviceDesk" if sys.platform == "darwin" else "meddevice-desk"
)
if not base.exists() and previous.is_dir():
    base = previous
profile = base / "profile.json"
settings = {}
if "MEDDEVICE_DATA" not in os.environ and profile.is_file():
    settings = json.loads(profile.read_text(encoding="utf8"))
DATA = (
    Path(os.environ.get("MEDDEVICE_DATA", settings.get("data", base)))
    .expanduser()
    .resolve()
)
source = os.environ.get("MEDDEVICE_SOURCE", settings.get("source"))
SOURCE = Path(source).expanduser().resolve() if source else None
STATE = Path(os.environ.get("MEDDEVICE_WORKSPACE", DATA / "workspace.sqlite"))
CATALOG = Path(os.environ.get("MEDDEVICE_COLLECTION", DATA / "collection.sqlite"))
