import json
from pathlib import Path


class Config:
    def __init__(self, path):
        self.path = Path(path)
        self.active_theme = ""
        self.enabled_plugins = []
        self.load()

    def load(self):
        try:
            loaded = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return
        active = loaded.get("active_theme")
        if isinstance(active, str):
            self.active_theme = active
        enabled = loaded.get("enabled_plugins")
        if isinstance(enabled, list):
            self.enabled_plugins = [str(item) for item in enabled]

    def save(self):
        data = {"active_theme": self.active_theme, "enabled_plugins": self.enabled_plugins}
        self.path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def set_active(self, theme_id):
        self.active_theme = theme_id
        self.save()

    def plugin_enabled(self, plugin_id):
        return plugin_id in self.enabled_plugins

    def set_plugin(self, plugin_id, enabled):
        remaining = [value for value in self.enabled_plugins if value != plugin_id]
        if enabled:
            remaining.append(plugin_id)
        self.enabled_plugins = remaining
        self.save()
