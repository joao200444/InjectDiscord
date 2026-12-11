import asyncio
import json
import sys
import urllib.request
from pathlib import Path

import websockets

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE / "core"))

import installer
import payload
from bdtheme import list_themes, resolve_theme
from cdp import Session
from config import Config
from launcher import discord_running, port_open, start_discord, stop_discord
from plugins import load_plugins

THEMES_DIR = BASE / "themes"
PLUGINS_DIR = BASE / "plugins"
RUNTIME = BASE / "core" / "runtime.js"
BDAPI = BASE / "core" / "bdapi.js"
CONFIG_FILE = BASE / "config.json"
LINKS_FILE = BASE / "links.txt"
PORT = 9222
POLL_SECONDS = 1.0
WATCH_SECONDS = 0.5
BINDING_NAME = "mdCommand"
HOST_MARKER = "discord.com"


def stamp(path):
    return path.stat().st_mtime_ns if path.exists() else 0


class Shared:
    def __init__(self):
        self.config = Config(CONFIG_FILE)
        self.signature = None
        self.links_stamp = None
        self.themes = []
        self.plugins = []
        self.broken = set()
        self.active_id = ""
        self.active_css = ""
        self.active_assets = {}
        self.source = ""
        self.eval_version = 0
        self.register_version = 0
        self.theme_version = 0

    def current_signature(self):
        files = list(THEMES_DIR.glob("*.css")) + list(PLUGINS_DIR.glob("*.js")) + [RUNTIME, BDAPI]
        return tuple((str(f), f.stat().st_mtime_ns) for f in files if f.exists())

    def build_source(self):
        plugins = [p for p in self.plugins if p["id"] not in self.broken]
        self.source = payload.build(self.themes, plugins, self.active_id, self.active_css, self.active_assets, RUNTIME.read_text(encoding="utf-8"), BDAPI.read_text(encoding="utf-8"))

    def sync_links(self):
        links = stamp(LINKS_FILE)
        if links != self.links_stamp:
            self.links_stamp = links
            installer.sync_links(LINKS_FILE, THEMES_DIR, PLUGINS_DIR)

    def resolve_active(self):
        match = next((t for t in self.themes if t["id"] == self.active_id), None)
        if match is None:
            return "", {}
        sources = installer.read_sources(THEMES_DIR)
        path = Path(match["path"])
        print("Carregando tema: " + match["name"])
        return resolve_theme(path, sources.get(path.name))

    def choose_active(self):
        ids = [t["id"] for t in self.themes]
        wanted = self.config.active_theme
        self.active_id = wanted if wanted in ids else ""

    def reload_files(self):
        self.sync_links()
        signature = self.current_signature()
        if signature == self.signature:
            return False
        self.signature = signature
        self.broken = set()
        self.themes = list_themes(THEMES_DIR)
        self.plugins = load_plugins(PLUGINS_DIR, self.config)
        self.choose_active()
        self.active_css, self.active_assets = self.resolve_active()
        self.build_source()
        self.eval_version += 1
        return True

    def activate(self, theme_id):
        if theme_id and theme_id not in [t["id"] for t in self.themes]:
            return
        self.config.set_active(theme_id)
        self.active_id = theme_id
        self.active_css, self.active_assets = self.resolve_active()
        self.build_source()
        self.theme_version += 1

    def toggle_plugin(self, plugin_id, enabled):
        for plugin in self.plugins:
            if plugin["id"] == plugin_id and not plugin["locked"]:
                plugin["enabled"] = enabled
                self.config.set_plugin(plugin_id, enabled)
        self.build_source()
        self.register_version += 1


async def validate_plugins(session, shared):
    for plugin in shared.plugins:
        if plugin["id"] in shared.broken or not plugin["enabled"]:
            continue
        expression, _ = payload.plugin_expression(plugin)
        result = await session.call("Runtime.compileScript", {"expression": expression, "sourceURL": plugin["id"] + ".js", "persistScript": False})
        details = result.get("exceptionDetails")
        if details:
            shared.broken.add(plugin["id"])
            print("Plugin com erro de sintaxe ignorado: %s (%s)" % (plugin["id"], details.get("text", "")))
    shared.build_source()


async def apply_source(session, shared, previous_identifier):
    if previous_identifier:
        await session.call("Page.removeScriptToEvaluateOnNewDocument", {"identifier": previous_identifier})
    added = await session.call("Page.addScriptToEvaluateOnNewDocument", {"source": shared.source})
    return added.get("identifier")


def fetch_targets():
    try:
        with urllib.request.urlopen("http://127.0.0.1:%d/json" % PORT, timeout=2) as response:
            return json.loads(response.read().decode("utf-8"))
    except (OSError, ValueError):
        return None


async def deliver_plugin(session, shared, plugin_id):
    plugin = next((p for p in shared.plugins if p["id"] == plugin_id), None)
    if plugin is None or plugin["locked"]:
        return
    expression, meta = payload.plugin_expression(plugin)
    checked = await session.call("Runtime.compileScript", {"expression": expression, "sourceURL": plugin_id + ".js", "persistScript": False})
    if checked.get("exceptionDetails"):
        shared.broken.add(plugin_id)
        await session.call("Runtime.evaluate", {"expression": toast_expression("Plugin com erro de sintaxe: " + plugin_id, "error")})
        return
    run = "window.__md.definePlugin(%s,%s);window.__md.startPlugin(%s)" % (json.dumps(meta), expression, json.dumps(plugin_id))
    await session.call("Runtime.evaluate", {"expression": run})


def toast_expression(message, kind):
    return "window.__md && window.__md.toast(%s,{type:%s})" % (json.dumps(message), json.dumps(kind))


async def handle_command(session, shared, command):
    kind = command.get("type")
    if kind == "theme":
        await asyncio.to_thread(shared.activate, str(command.get("id", "")))
    elif kind == "plugin":
        plugin_id = str(command.get("id", ""))
        enabled = bool(command.get("enabled"))
        shared.toggle_plugin(plugin_id, enabled)
        if enabled:
            await deliver_plugin(session, shared, plugin_id)
    elif kind == "install":
        try:
            url = str(command.get("url", ""))
            if installer.is_plugin_link(url):
                plugin_id = await asyncio.to_thread(installer.install_plugin, url, PLUGINS_DIR)
                print("Plugin instalado: " + plugin_id)
            else:
                theme_id = await asyncio.to_thread(installer.install, url, THEMES_DIR)
                await asyncio.to_thread(shared.reload_files)
                print("Tema instalado: " + theme_id)
        except (OSError, ValueError) as error:
            await session.call("Runtime.evaluate", {"expression": toast_expression("Falha ao instalar: %s" % error, "error")})


async def watch_target(target, shared):
    title = target.get("title") or target.get("id")
    holder = {}

    def on_event(message):
        params = message.get("params", {})
        if message.get("method") != "Runtime.bindingCalled" or params.get("name") != BINDING_NAME:
            return
        try:
            command = json.loads(params.get("payload", "{}"))
        except ValueError:
            return
        if isinstance(command, dict):
            asyncio.create_task(handle_command(holder["session"], shared, command))

    try:
        async with websockets.connect(target["webSocketDebuggerUrl"], max_size=None) as ws:
            session = Session(ws, on_event)
            holder["session"] = session
            session.start()
            await session.call("Page.enable")
            await session.call("Runtime.enable")
            await session.call("Runtime.addBinding", {"name": BINDING_NAME})
            await validate_plugins(session, shared)
            identifier = await apply_source(session, shared, None)
            await session.call("Runtime.evaluate", {"expression": shared.source})
            seen_eval = shared.eval_version
            seen_register = shared.register_version
            seen_theme = shared.theme_version
            print("Injetado em: " + title)
            while not session.closed.is_set():
                try:
                    await asyncio.wait_for(session.closed.wait(), WATCH_SECONDS)
                except asyncio.TimeoutError:
                    pass
                if session.closed.is_set():
                    break
                if shared.eval_version != seen_eval:
                    seen_eval = shared.eval_version
                    seen_register = shared.register_version
                    seen_theme = shared.theme_version
                    await validate_plugins(session, shared)
                    identifier = await apply_source(session, shared, identifier)
                    await session.call("Runtime.evaluate", {"expression": shared.source})
                    print("Atualizado em: " + title)
                elif shared.theme_version != seen_theme:
                    seen_theme = shared.theme_version
                    seen_register = shared.register_version
                    identifier = await apply_source(session, shared, identifier)
                    expression = "window.__md && window.__md.setActive(%s,%s,%s)" % (json.dumps(shared.active_id), json.dumps(shared.active_css), json.dumps(shared.active_assets))
                    await session.call("Runtime.evaluate", {"expression": expression})
                elif shared.register_version != seen_register:
                    seen_register = shared.register_version
                    identifier = await apply_source(session, shared, identifier)
    except Exception as error:
        print("Erro em %s: %s" % (title, error))


def ask_restart():
    answer = input("O Discord esta aberto sem a porta de depuracao. Fechar e reabrir agora? [s/N] ")
    return answer.strip().lower() in ("s", "sim", "y", "yes")


def ensure_discord(auto_restart):
    if port_open(PORT):
        return True
    if discord_running():
        if not (auto_restart or ask_restart()):
            print("Feche o Discord por completo (Sair pela bandeja) e rode de novo.")
            return False
        stop_discord()
    if not start_discord(PORT):
        print("Nao encontrei o Discord instalado.")
        return False
    print("Abrindo o Discord com depuracao na porta %d..." % PORT)
    return True


def is_discord_page(target):
    return target.get("type") == "page" and "webSocketDebuggerUrl" in target and HOST_MARKER in target.get("url", "")


async def main(auto_restart):
    if not ensure_discord(auto_restart):
        return
    shared = Shared()
    running = {}
    while True:
        targets = await asyncio.to_thread(fetch_targets)
        if targets is not None:
            await asyncio.to_thread(shared.reload_files)
            live = {t.get("id") for t in targets}
            for target in targets:
                if not is_discord_page(target):
                    continue
                task = running.get(target["id"])
                if task is None or task.done():
                    running[target["id"]] = asyncio.create_task(watch_target(target, shared))
            for key in [k for k, t in running.items() if t.done() and k not in live]:
                del running[key]
        await asyncio.sleep(POLL_SECONDS)


if __name__ == "__main__":
    try:
        asyncio.run(main("--restart" in sys.argv))
    except KeyboardInterrupt:
        sys.exit(0)
