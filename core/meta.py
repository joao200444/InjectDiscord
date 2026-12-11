import re

HEADER = re.compile(r"/\*\*(.*?)\*/", re.DOTALL)
FIELD = re.compile(r"^\s*\*?\s*@(\w+)[ \t]+(.+?)\s*$", re.MULTILINE)


def parse_meta(source, fallback_name):
    meta = {"name": fallback_name, "author": "", "version": "", "description": ""}
    match = HEADER.search(source[:4000])
    if match:
        for key, value in FIELD.findall(match.group(1)):
            if key in meta:
                meta[key] = value.strip()
    return meta
