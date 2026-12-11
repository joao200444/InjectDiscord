import gzip
import hashlib
import ipaddress
import socket
import urllib.request
import zlib
from pathlib import Path
from urllib.parse import quote, urlparse, urlsplit, urlunsplit

TIMEOUT_SECONDS = 25
DEFAULT_LIMIT = 3_000_000
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
CACHE_DIR = Path(__file__).resolve().parent.parent / "cache"
MEMORY = {}


def is_public_https(url):
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname:
        return False
    try:
        infos = socket.getaddrinfo(parsed.hostname, 443, proto=socket.IPPROTO_TCP)
    except OSError:
        return False
    for info in infos:
        address = ipaddress.ip_address(info[4][0])
        if address.is_private or address.is_loopback or address.is_link_local or address.is_reserved:
            return False
    return True


def decode(raw, encoding):
    if encoding == "gzip" or raw[:2] == b"\x1f\x8b":
        return gzip.decompress(raw)
    if encoding == "deflate":
        return zlib.decompress(raw)
    return raw


def encode_url(url):
    parts = urlsplit(url)
    return urlunsplit((parts.scheme, parts.netloc, quote(parts.path, safe="/%:@+,;=~!$&'()*-._"), quote(parts.query, safe="=&%+,;:@/?-._~"), ""))


def download(url, limit):
    url = encode_url(url)
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "gzip, deflate"})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        raw = response.read(limit + 1)
        encoding = (response.headers.get("Content-Encoding") or "").lower()
    body = decode(raw, encoding)
    if len(body) > limit:
        raise ValueError("resposta grande demais")
    return body


def fetch_fresh(url, limit=DEFAULT_LIMIT):
    if not is_public_https(url):
        raise ValueError("link invalido ou nao publico")
    return download(url, limit)


def fetch(url, limit=DEFAULT_LIMIT):
    if url in MEMORY:
        return MEMORY[url]
    cache_file = CACHE_DIR / hashlib.sha1(url.encode("utf-8")).hexdigest()
    body = None
    if cache_file.exists():
        body = cache_file.read_bytes()
    elif is_public_https(url):
        try:
            body = download(url, limit)
            CACHE_DIR.mkdir(exist_ok=True)
            cache_file.write_bytes(body)
        except (OSError, ValueError, zlib.error, EOFError):
            body = None
    MEMORY[url] = body
    return body
