import json
import re

from meta import parse_meta

ALWAYS_ON = ("modpanel",)
LEGACY_META = re.compile(r"//META(\{.*?\})\*//", re.DOTALL)


def legacy_name(code):
    match = LEGACY_META.search(code[:2000])
    if not match:
        return None
    try:
        name = json.loads(match.group(1)).get("name", "")
    except ValueError:
        return None
    return name if re.fullmatch(r"[A-Za-z_$][\w$]*", name) else None



def load_plugins(directory, config):
    if not directory.exists():
        return []
    plugins = []
    for path in sorted(directory.glob("*.js")):
        try:
            code = path.read_text(encoding="utf-8-sig", errors="replace")
        except OSError:
            continue
        plugin_id = path.name.split(".")[0]
        meta = parse_meta(code, plugin_id)
        legacy = legacy_name(code)
        if legacy and "module.exports" not in code:
            code += "\nmodule.exports = " + legacy + ";"
            if meta["name"] == plugin_id:
                meta["name"] = legacy
        locked = plugin_id in ALWAYS_ON
        plugins.append({
            "id": plugin_id,
            "name": meta["name"],
            "author": meta["author"],
            "version": meta["version"],
            "description": meta["description"],
            "locked": locked,
            "enabled": locked or config.plugin_enabled(plugin_id),
            "code": code,
        })
    return plugins
