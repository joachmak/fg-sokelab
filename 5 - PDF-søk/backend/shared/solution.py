"""Ferdig: lasting av løsningsforslaget (for fasilitator).

Løsningsforslaget ligger i `fasilitator/losning/`, som ikke sjekkes inn i git.
Når bryteren «Løsningsforslaget» er slått på i frontend, bruker søke-API-et og
indekseringsmodulen filene derfra (`sok.py` og `indeksering.py`) i stedet for
`sokemotor/sok.py` og `sokemotor/indeksering.py`.

Løsningsforslaget skriver til en egen indeks (`SOLUTION_INDEX`), så deltakernes
indeks aldri blir rørt når man bytter frem og tilbake.
"""

import importlib.util
import os
from pathlib import Path
from types import ModuleType

SOLUTION_DIR = Path(os.getenv("SOLUTION_DIR", "/fasilitator/losning"))
SOLUTION_INDEX = "iir-losning"
MODULES = ("sok", "indeksering")

_cache: dict[str, tuple[float, ModuleType]] = {}


def available() -> bool:
    return all((SOLUTION_DIR / f"{name}.py").is_file() for name in MODULES)


def load(name: str) -> ModuleType:
    """Laster `fasilitator/losning/<name>.py` (på nytt hvis filen er endret)."""
    path = SOLUTION_DIR / f"{name}.py"
    mtime = path.stat().st_mtime
    cached = _cache.get(name)
    if cached and cached[0] == mtime:
        return cached[1]
    spec = importlib.util.spec_from_file_location(f"losning_{name}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.INDEX_NAME = SOLUTION_INDEX  # funksjonene leser INDEX_NAME ved kall
    _cache[name] = (mtime, module)
    return module
