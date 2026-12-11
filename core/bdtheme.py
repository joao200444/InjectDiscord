import base64
import hashlib
import re
from urllib.parse import urljoin, urlparse

from meta import parse_meta
from netfetch import fetch

MAX_IMPORT_DEPTH = 4
MAX_ASSET_BYTES = 12_000_000
ASSET_BUDGET = 40_000_000
INLINE_LIMIT = 120_000
SKIP_HOST_SUFFIXES = ("discord.com", "discordapp.com", "discordapp.net")
IMPORT_PATTERN = re.compile(r"@import\s+(?:url\(\s*)?(?:'([^']+)'|\"([^\"]+)\"|([^)\s;]+))\s*\)?[^;]*;")
FONT_FACE = re.compile(r"@font-face\s*\{[^}]*\}", re.DOTALL)
URL_PATTERN = re.compile(r"url\(\s*(['\"]?)([^)'\"]+)\1\s*\)")
LATIN_RANGE = "U+0000-00FF"
SIGNATURES = (
    (b"\x89PNG", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"GIF8", "image/gif"),
    (b"wOF2", "font/woff2"),
    (b"wOFF", "font/woff"),
    (b"OTTO", "font/otf"),
    (b"\x00\x01\x00\x00", "font/ttf"),
)


def sniff(body):
    for magic, mime in SIGNATURES:
        if body.startswith(magic):
            return mime
    if body[:4] == b"RIFF" and body[8:12] == b"WEBP":
        return "image/webp"
    if body[4:12] in (b"ftypavif", b"ftypavis"):
        return "image/avif"
    if b"<svg" in body[:1024]:
        return "image/svg+xml"
    return None


def absolutize(css, base):
    def replace(match):
        target = match.group(2).strip()
        if target.startswith(("data:", "#", "http://", "https://")):
            return match.group(0)
        return "url(%s%s%s)" % (match.group(1), urljoin(base, target), match.group(1))
    return URL_PATTERN.sub(replace, css)


def localize(css, directory):
    def replace(match):
        target = match.group(2).strip()
        if target.startswith(("data:", "#", "http://", "https://", "//")):
            return match.group(0)
        candidate = (directory / target.split("?")[0]).resolve()
        try:
            candidate.relative_to(directory.resolve())
            body = candidate.read_bytes()
        except (OSError, ValueError):
            return match.group(0)
        mime = sniff(body)
        if mime is None or len(body) > MAX_ASSET_BYTES:
            return match.group(0)
        return "url(data:%s;base64,%s)" % (mime, base64.b64encode(body).decode("ascii"))
    return URL_PATTERN.sub(replace, css)


def filter_faces(match):
    block = match.group(0)
    unicode_range = re.search(r"unicode-range\s*:\s*([^;}]+)", block)
    if unicode_range and LATIN_RANGE not in unicode_range.group(1):
        return ""
    return block


def inline_imports(css, base, depth, seen):
    def expand(match):
        target = match.group(1) or match.group(2) or match.group(3)
        url = urljoin(base, target)
        if depth >= MAX_IMPORT_DEPTH or url in seen or not url.startswith("https://"):
            return ""
        raw = fetch(url)
        if raw is None:
            return ""
        text = absolutize(raw.decode("utf-8-sig", errors="replace"), url)
        return inline_imports(text, url, depth + 1, seen | {url})
    return IMPORT_PATTERN.sub(expand, css)


def skipped_host(url):
    host = (urlparse(url).hostname or "").lower()
    return any(host == suffix or host.endswith("." + suffix) for suffix in SKIP_HOST_SUFFIXES)


def embed_assets(css):
    spent = [0]
    assets = {}

    def swap(match):
        target = match.group(2).strip()
        if not target.startswith("https://") or skipped_host(target):
            return match.group(0)
        body = fetch(target, MAX_ASSET_BYTES)
        if body is None:
            return match.group(0)
        mime = sniff(body)
        if mime is None:
            return match.group(0)
        encoded = base64.b64encode(body).decode("ascii")
        if len(body) <= INLINE_LIMIT or mime.startswith("font/"):
            return "url(data:%s;base64,%s)" % (mime, encoded)
        key = hashlib.sha1(target.encode("utf-8")).hexdigest()[:16]
        if key not in assets:
            if spent[0] + len(body) > ASSET_BUDGET:
                return match.group(0)
            spent[0] += len(body)
            assets[key] = {"m": mime, "d": encoded}
        return "url(mdasset:%s)" % key
    return URL_PATTERN.sub(swap, css), assets


def read_meta(path):
    source = path.read_text(encoding="utf-8-sig", errors="replace")
    theme_id = path.name.split(".")[0]
    meta = parse_meta(source, theme_id)
    meta["id"] = theme_id
    meta["path"] = str(path)
    return meta


def list_themes(directory):
    if not directory.exists():
        return []
    themes = []
    for path in sorted(directory.glob("*.css")):
        try:
            themes.append(read_meta(path))
        except OSError:
            continue
    return themes


def resolve_theme(path, source_url):
    css = path.read_text(encoding="utf-8-sig", errors="replace")
    base = source_url or "https://local.invalid/"
    if source_url:
        css = absolutize(css, source_url)
    else:
        css = localize(css, path.parent)
    css = inline_imports(css, base, 0, set())
    css = FONT_FACE.sub(filter_faces, css)
    return embed_assets(css)
