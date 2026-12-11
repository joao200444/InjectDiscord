import json
import re
from pathlib import Path
from urllib.parse import urlparse

from meta import parse_meta
from netfetch import fetch_fresh

THEME_LIMIT = 3_000_000
SOURCES_NAME = ".sources.json"
BLOB_PATTERN = re.compile(r"^https://github\.com/([^/]+)/([^/]+)/blob/(.+)$")


def normalize_link(url):
    url = url.strip()
    match = BLOB_PATTERN.match(url)
    if match:
        url = "https://raw.githubusercontent.com/%s/%s/%s" % match.groups()
    if not url.startswith("https://"):
        raise ValueError("use um link https")
    return url.split("#")[0]


def read_sources(directory):
    try:
        data = json.loads((directory / SOURCES_NAME).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def write_sources(directory, sources):
    (directory / SOURCES_NAME).write_text(json.dumps(sources, indent=2), encoding="utf-8")


def slug(text):
    cleaned = re.sub(r"[^a-z0-9_-]+", "-", text.lower()).strip("-")
    return cleaned or "tema"


def is_plugin_link(url):
    return urlparse(url).path.lower().endswith(".plugin.js")


def install_plugin(url, directory):
    link = normalize_link(url)
    text = fetch_fresh(link, THEME_LIMIT).decode("utf-8-sig", errors="replace")
    if text.lstrip().startswith("<") or not ("module.exports" in text or "//META" in text):
        raise ValueError("o link nao e um plugin do BetterDiscord")
    fallback = Path(urlparse(link).path).name.split(".")[0] or "plugin"
    plugin_id = slug(parse_meta(text, fallback)["name"])
    directory.mkdir(exist_ok=True)
    (directory / (plugin_id + ".plugin.js")).write_text(text, encoding="utf-8")
    return plugin_id


def install(url, directory):
    link = normalize_link(url)
    text = fetch_fresh(link, THEME_LIMIT).decode("utf-8-sig", errors="replace")
    if text.lstrip().startswith("<") or "{" not in text:
        raise ValueError("o link nao e um tema CSS")
    fallback = Path(urlparse(link).path).name.split(".")[0] or "tema"
    theme_id = slug(parse_meta(text, fallback)["name"])
    directory.mkdir(exist_ok=True)
    name = theme_id + ".theme.css"
    (directory / name).write_text(text, encoding="utf-8")
    sources = read_sources(directory)
    sources[name] = link
    write_sources(directory, sources)
    return theme_id


def sync_links(links_file, directory, plugins_directory):
    if not links_file.exists():
        return []
    known = set(read_sources(directory).values())
    installed = []
    for line in links_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        try:
            link = normalize_link(line)
            if is_plugin_link(link):
                if not (plugins_directory / (slug(Path(urlparse(link).path).name.split(".")[0]) + ".plugin.js")).exists():
                    installed.append(install_plugin(link, plugins_directory))
            elif link not in known:
                installed.append(install(link, directory))
        except (OSError, ValueError) as error:
            print("Link ignorado (%s): %s" % (line, error))
    return installed
