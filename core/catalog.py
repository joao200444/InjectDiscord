import json
import re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

from installer import read_sources, write_sources
from netfetch import fetch_fresh

CATALOG_URL = "https://api.betterdiscord.app/v3/store/addons"
CATALOG_LIMIT = 8_000_000
FILE_LIMIT = 10_000_000
ALLOWED_SOURCE_HOSTS = ("raw.githubusercontent.com",)
SUFFIXES = {"plugin": ".plugin.js", "theme": ".theme.css"}
SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")
WORKERS = 8


def fetch_catalog():
    body = fetch_fresh(CATALOG_URL, CATALOG_LIMIT)
    data = json.loads(body.decode("utf-8"))
    if not isinstance(data, list):
        raise ValueError("catalogo em formato inesperado")
    return data


def safe_file_name(entry):
    suffix = SUFFIXES[entry["type"]]
    stem = SAFE_NAME.sub("-", str(entry.get("file_name", "")).split(".")[0]).strip("-")
    if not stem:
        stem = SAFE_NAME.sub("-", str(entry.get("name", "item"))).strip("-") or "item"
    return stem + suffix


def valid_entry(entry):
    if not isinstance(entry, dict) or entry.get("type") not in SUFFIXES:
        return False
    host = urlparse(str(entry.get("latest_source_url", ""))).hostname
    return host in ALLOWED_SOURCE_HOSTS


def looks_right(kind, text):
    if text.lstrip().startswith("<"):
        return False
    if kind == "plugin":
        return "class " in text or "module.exports" in text or "//META" in text
    return "{" in text or "@import" in text


def download_entry(entry, directories):
    target = directories[entry["type"]] / safe_file_name(entry)
    if target.exists():
        return "existe", entry, None
    text = fetch_fresh(entry["latest_source_url"], FILE_LIMIT).decode("utf-8-sig", errors="replace")
    if not looks_right(entry["type"], text):
        return "invalido", entry, None
    target.write_text(text, encoding="utf-8")
    return "baixado", entry, target.name


def download_all(kinds, directories, limit, report):
    entries = [e for e in fetch_catalog() if valid_entry(e) and e["type"] in kinds]
    if limit:
        entries = entries[:limit]
    for directory in directories.values():
        directory.mkdir(exist_ok=True)
    counts = {"baixado": 0, "existe": 0, "invalido": 0, "erro": 0}
    sources = read_sources(directories["theme"])

    def work(entry):
        try:
            return download_entry(entry, directories)
        except Exception as error:
            return "erro", entry, str(error)

    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        for status, entry, detail in pool.map(work, entries):
            counts[status] += 1
            if status == "baixado" and entry["type"] == "theme":
                sources[detail] = entry["latest_source_url"]
            report(status, entry, detail)
    write_sources(directories["theme"], sources)
    return counts
