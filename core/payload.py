import json


def public_state(themes, plugins, active_id, active_css, active_assets):
    return {
        "themes": [
            {key: theme[key] for key in ("id", "name", "author", "version", "description")} | {"enabled": theme["id"] == active_id}
            for theme in themes
        ],
        "activeCss": active_css or "",
        "activeAssets": active_assets or {},
        "plugins": [{key: value for key, value in plugin.items() if key != "code"} for plugin in plugins],
    }


def plugin_expression(plugin):
    meta = {key: plugin[key] for key in ("id", "name", "author", "version", "description", "locked")}
    return "(function(module,exports,require,BdApi,global,__filename,__dirname,process){" + plugin["code"] + "\n})", meta


def build(themes, plugins, active_id, active_css, active_assets, runtime_js, bdapi_js):
    parts = [runtime_js, bdapi_js, "boot(%s);" % json.dumps(public_state(themes, plugins, active_id, active_css, active_assets))]
    for plugin in plugins:
        if not plugin["enabled"]:
            continue
        expression, meta = plugin_expression(plugin)
        parts.append("plugin(%s,%s);" % (json.dumps(meta), expression))
    parts.append("ready();")
    return "(function(){\n" + "\n".join(parts) + "\n})();"
