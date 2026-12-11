var prev = window.__md;
if (prev && prev.dispose) {
  try { prev.dispose(); } catch (e) {}
}

var state = { themes: [], plugins: [], activeCss: "", activeAssets: {} };
var defs = {};
var runs = {};
var toastHost = null;
var blobUrls = [];
var storageFrame = null;
var disposers = [];

function root() {
  return document.head || document.documentElement;
}

function setStyle(id, css) {
  var node = document.getElementById(id);
  if (!node) {
    node = document.createElement("style");
    node.id = id;
    root().appendChild(node);
  }
  node.textContent = css;
}

function removeStyle(id) {
  var node = document.getElementById(id);
  if (node) {
    node.remove();
  }
}

function send(message) {
  if (typeof window.mdCommand === "function") {
    window.mdCommand(JSON.stringify(message));
  }
}

function storageArea(name) {
  try {
    if (window[name]) {
      return window[name];
    }
  } catch (e) {}
  if (!storageFrame || !storageFrame.contentWindow) {
    storageFrame = document.createElement("iframe");
    storageFrame.style.display = "none";
    document.documentElement.appendChild(storageFrame);
  }
  return storageFrame.contentWindow[name];
}

function flag(key, value) {
  var area = storageArea("sessionStorage");
  var full = "moddiscord:flag:" + key;
  if (value === undefined) {
    return area.getItem(full);
  }
  if (value === null) {
    area.removeItem(full);
  } else {
    area.setItem(full, String(value));
  }
}

function toast(message, options) {
  var kind = (options && options.type) || "info";
  var colors = { info: "#16b195", success: "#1c9749", warning: "#f0b232", error: "#da373c" };
  if (!toastHost || !toastHost.isConnected) {
    toastHost = document.createElement("div");
    toastHost.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;";
    document.documentElement.appendChild(toastHost);
  }
  var node = document.createElement("div");
  node.textContent = message;
  node.style.cssText = "background:#121212;color:#f0f1f7;border:1px solid " + colors[kind] + ";border-left:4px solid " + colors[kind] + ";border-radius:10px;padding:10px 16px;font:600 14px sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5);opacity:0;transform:translateY(8px);transition:all .25s;max-width:70vw;";
  toastHost.appendChild(node);
  requestAnimationFrame(function () {
    node.style.opacity = "1";
    node.style.transform = "none";
  });
  setTimeout(function () {
    node.style.opacity = "0";
    setTimeout(function () { node.remove(); }, 300);
  }, 3200);
}

function revokeBlobs() {
  blobUrls.forEach(function (url) { URL.revokeObjectURL(url); });
  blobUrls = [];
}

function materialize(css, assets) {
  var keys = Object.keys(assets || {});
  if (!keys.length) {
    return css;
  }
  var urls = {};
  keys.forEach(function (key) {
    var raw = atob(assets[key].d);
    var bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) {
      bytes[i] = raw.charCodeAt(i);
    }
    var url = URL.createObjectURL(new Blob([bytes], { type: assets[key].m }));
    blobUrls.push(url);
    urls[key] = url;
  });
  return css.replace(/mdasset:([0-9a-f]{16})/g, function (all, key) { return urls[key] || all; });
}

function applyThemes() {
  revokeBlobs();
  document.querySelectorAll("style[id^='md-theme-']").forEach(function (node) { node.remove(); });
  state.themes.forEach(function (theme) {
    if (theme.enabled && state.activeCss) {
      setStyle("md-theme-" + theme.id, materialize(state.activeCss, state.activeAssets));
    }
  });
}

function notifyThemes() {
  window.dispatchEvent(new CustomEvent("moddiscord:themes"));
}

function setActive(id, css, assets) {
  state.themes.forEach(function (theme) {
    theme.enabled = theme.id === id;
  });
  state.activeCss = css || "";
  state.activeAssets = assets || {};
  applyThemes();
  notifyThemes();
  var active = state.themes.filter(function (theme) { return theme.enabled; })[0];
  if (active) {
    toast("Tema aplicado: " + active.name, { type: "success" });
  }
}

function setTheme(id) {
  var current = state.themes.filter(function (theme) { return theme.enabled; })[0];
  if (current && current.id === id) {
    state.themes.forEach(function (theme) { theme.enabled = false; });
    state.activeCss = "";
    state.activeAssets = {};
    applyThemes();
    notifyThemes();
    send({ type: "theme", id: "" });
    return;
  }
  var target = state.themes.filter(function (theme) { return theme.id === id; })[0];
  if (target) {
    toast("Carregando " + target.name + "...");
    send({ type: "theme", id: id });
  }
}

function installLink(url) {
  toast("Baixando...");
  send({ type: "install", url: url });
}

function requireStub(name) {
  var table = {
    electron: {
      shell: { openExternal: function (url) { window.open(url, "_blank"); } },
      clipboard: { writeText: function (text) { return navigator.clipboard.writeText(text); } },
      ipcRenderer: { on: function () {}, send: function () {}, invoke: function () { return Promise.resolve(); } }
    },
    path: {
      join: function () { return Array.prototype.join.call(arguments, "/").replace(/\/+/g, "/"); },
      basename: function (p) { return String(p).split(/[\\/]/).pop(); },
      extname: function (p) { var m = /\.[^./\\]+$/.exec(String(p)); return m ? m[0] : ""; }
    },
    process: { env: {}, platform: "win32" }
  };
  if (table[name]) {
    return table[name];
  }
  return new Proxy({}, { get: function () { throw new Error("modulo indisponivel: " + name); } });
}

function startPlugin(id) {
  var def = defs[id];
  if (!def || runs[id]) {
    return;
  }
  var module = { exports: {} };
  try {
    var api = makeBdApi(id, def.meta);
    var fakeProcess = { env: {}, platform: "win32", versions: {} };
    def.factory(module, module.exports, requireStub, api, window, id + ".plugin.js", "/", fakeProcess);
    var exported = module.exports;
    var instance = exported;
    if (typeof exported === "function") {
      if (exported.prototype && typeof exported.prototype.start === "function") {
        instance = new exported(def.meta);
      } else {
        var made = exported(def.meta);
        instance = made && typeof made.start === "function" ? made : {};
      }
    }
    instance = instance || {};
    if (id.toLowerCase().indexOf("pluginlibrary") >= 0 && !window.ZeresPluginLibrary && module.exports) {
      window.ZeresPluginLibrary = module.exports;
    }
    runs[id] = instance;
    if (typeof instance.load === "function") {
      instance.load();
    }
    if (typeof instance.start === "function") {
      instance.start();
    }
    notifyThemes();
  } catch (error) {
    delete runs[id];
    console.error("moddiscord plugin " + id, error);
    toast("Plugin " + def.meta.name + " falhou: " + error.message, { type: "error" });
  }
}

function stopPlugin(id) {
  var instance = runs[id];
  if (!instance) {
    return;
  }
  try {
    if (typeof instance.stop === "function") {
      instance.stop();
    }
  } catch (error) {
    console.error("moddiscord plugin " + id, error);
  }
  unpatchCaller(id);
  document.querySelectorAll("style[id^='md-css-" + id + "-']").forEach(function (node) { node.remove(); });
  delete runs[id];
}

function pluginSettings(id) {
  var instance = runs[id];
  if (!instance || typeof instance.getSettingsPanel !== "function") {
    return null;
  }
  try {
    return instance.getSettingsPanel();
  } catch (error) {
    console.error("moddiscord settings " + id, error);
    return null;
  }
}

function hasSettings(id) {
  return !!(runs[id] && typeof runs[id].getSettingsPanel === "function");
}

function setPlugin(id, enabled) {
  var item = state.plugins.filter(function (plugin) { return plugin.id === id; })[0];
  if (!item || item.locked) {
    return;
  }
  item.enabled = enabled;
  if (!enabled) {
    stopPlugin(id);
  }
  send({ type: "plugin", id: id, enabled: enabled });
  notifyThemes();
}

function dispose() {
  Object.keys(runs).forEach(stopPlugin);
  disposers.forEach(function (fn) { try { fn(); } catch (e) {} });
  document.querySelectorAll("style[id^='md-theme-']").forEach(function (node) { node.remove(); });
  revokeBlobs();
  if (toastHost) {
    toastHost.remove();
  }
}

window.__md = { dispose: dispose, setActive: setActive, toast: toast, definePlugin: plugin, startPlugin: startPlugin };

function whenReady(fn) {
  if (root()) {
    fn();
    return;
  }
  var timer = setInterval(function () {
    if (root()) {
      clearInterval(timer);
      fn();
    }
  }, 5);
}

function boot(data) {
  state = data;
}

function plugin(meta, factory) {
  defs[meta.id] = { meta: meta, factory: factory };
}

function ready() {
  whenReady(function () {
    applyThemes();
    state.plugins.forEach(function (item) {
      if (item.enabled) {
        startPlugin(item.id);
      }
    });
  });
}
