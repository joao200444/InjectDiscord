var wpRequires = null;
var patchStore = new Map();
var patchList = [];

function webpackRequires() {
  if (wpRequires) {
    return wpRequires;
  }
  var chunk = window.webpackChunkdiscord_app;
  if (!chunk) {
    return [];
  }
  var found = [];
  try {
    chunk.push([[Symbol("moddiscord")], {}, function (req) { found.push(req); }]);
  } catch (e) {}
  wpRequires = found.filter(function (req) { return req && req.c; });
  return wpRequires;
}

function allModules() {
  var list = [];
  webpackRequires().forEach(function (req) {
    Object.keys(req.c).forEach(function (key) {
      var mod = req.c[key];
      if (mod && mod.exports) {
        list.push(mod);
      }
    });
  });
  return list;
}

function safe(fn, value, mod, id) {
  try {
    return fn(value, mod, id);
  } catch (e) {
    return false;
  }
}

function searchModules(filter, options) {
  var opts = options || {};
  var first = opts.first !== false;
  var found = [];
  var mods = allModules();
  for (var i = 0; i < mods.length; i++) {
    var exp = mods[i].exports;
    if (!exp || exp === window || exp === document.documentElement) {
      continue;
    }
    var candidates = [exp];
    try {
      if (exp.default) {
        candidates.push(exp.default);
      }
      if (opts.searchExports !== false && typeof exp === "object") {
        Object.keys(exp).forEach(function (key) {
          try { candidates.push(exp[key]); } catch (e) {}
        });
      }
    } catch (e) {}
    for (var j = 0; j < candidates.length; j++) {
      var value = candidates[j];
      if (value && safe(filter, value, mods[i], mods[i].id)) {
        found.push(value);
        if (first) {
          return value;
        }
        break;
      }
    }
  }
  return first ? undefined : found;
}

function splitArgs(args) {
  var list = Array.prototype.slice.call(args);
  var last = list[list.length - 1];
  var options = last && typeof last === "object" && typeof last !== "function" ? list.pop() : {};
  return { filters: list, options: options };
}

var Filters = {
  byProps: function () {
    var props = Array.prototype.slice.call(arguments);
    return function (m) { return props.every(function (p) { return m[p] !== undefined; }); };
  },
  byDisplayName: function (name) {
    return function (m) { return m.displayName === name || (m.default && m.default.displayName === name); };
  },
  byStrings: function () {
    var parts = Array.prototype.slice.call(arguments);
    return function (m) {
      var text = typeof m === "function" ? Function.prototype.toString.call(m) : "";
      return parts.every(function (p) { return text.indexOf(p) >= 0; });
    };
  },
  byStoreName: function (name) {
    return function (m) { return m && m._dispatchToken && typeof m.getName === "function" && m.getName() === name; };
  },
  combine: function () {
    var fns = Array.prototype.slice.call(arguments);
    return function (m, mod, id) { return fns.every(function (fn) { return fn(m, mod, id); }); };
  }
};
Filters.byKeys = Filters.byProps;

var Webpack = {
  Filters: Filters,
  getModule: function () {
    var parsed = splitArgs(arguments);
    var filter = parsed.filters.length > 1 ? Filters.combine.apply(null, parsed.filters) : parsed.filters[0];
    return searchModules(filter, parsed.options);
  },
  getModules: function (filter) { return searchModules(filter, { first: false }); },
  getByProps: function () { return searchModules(Filters.byProps.apply(null, arguments)); },
  getByKeys: function () { return searchModules(Filters.byProps.apply(null, arguments)); },
  getByDisplayName: function (name) { return searchModules(Filters.byDisplayName(name)); },
  getByStrings: function () { return searchModules(Filters.byStrings.apply(null, arguments), { searchExports: true }); },
  getStore: function (name) { return searchModules(Filters.byStoreName(name)); },
  getBulk: function () {
    var queries = Array.prototype.slice.call(arguments);
    return queries.map(function (query) { return Webpack.getModule(query.filter, { first: query.first !== false }); });
  },
  waitForModule: function (filter, options) {
    return new Promise(function (resolve) {
      var tries = 0;
      var timer = setInterval(function () {
        var found = searchModules(filter, options);
        tries += 1;
        if (found || tries > 120) {
          clearInterval(timer);
          resolve(found);
        }
      }, 500);
    });
  }
};

function wrapMethod(record) {
  var wrapper = function () {
    var self = this;
    var args = arguments;
    var list = record.list.slice();
    list.filter(function (p) { return p.type === "before"; }).forEach(function (p) {
      try { p.cb(self, args); } catch (e) { console.error("moddiscord patch", e); }
    });
    var run = function () { return record.original.apply(self, arguments.length ? arguments : args); };
    var chain = run;
    list.filter(function (p) { return p.type === "instead"; }).forEach(function (p) {
      var inner = chain;
      chain = function () { return p.cb(self, arguments.length ? arguments : args, inner); };
    });
    var result = chain.apply(self, args);
    list.filter(function (p) { return p.type === "after"; }).forEach(function (p) {
      try {
        var replaced = p.cb(self, args, result);
        if (replaced !== undefined) {
          result = replaced;
        }
      } catch (e) { console.error("moddiscord patch", e); }
    });
    return result;
  };
  Object.keys(record.original).forEach(function (key) {
    try { wrapper[key] = record.original[key]; } catch (e) {}
  });
  return wrapper;
}

function addPatch(caller, type, target, name, cb) {
  if (!target || typeof target[name] !== "function") {
    return function () {};
  }
  var methods = patchStore.get(target);
  if (!methods) {
    methods = new Map();
    patchStore.set(target, methods);
  }
  var record = methods.get(name);
  if (!record) {
    record = { original: target[name], list: [], wrapper: null };
    record.wrapper = wrapMethod(record);
    target[name] = record.wrapper;
    methods.set(name, record);
  }
  var entry = { caller: caller, type: type, cb: cb, target: target, name: name };
  record.list.push(entry);
  patchList.push(entry);
  return function () { removePatch(entry); };
}

function removePatch(entry) {
  var methods = patchStore.get(entry.target);
  var record = methods && methods.get(entry.name);
  patchList = patchList.filter(function (p) { return p !== entry; });
  if (!record) {
    return;
  }
  record.list = record.list.filter(function (p) { return p !== entry; });
  if (!record.list.length) {
    if (entry.target[entry.name] === record.wrapper) {
      entry.target[entry.name] = record.original;
    }
    methods.delete(entry.name);
  }
}

function unpatchCaller(caller) {
  patchList.filter(function (p) { return p.caller === caller; }).forEach(removePatch);
}

disposers.push(function () {
  patchList.slice().forEach(removePatch);
});

function makePatcher(fixedCaller) {
  var build = function (type) {
    return function () {
      var a = arguments;
      return fixedCaller ? addPatch(fixedCaller, type, a[0], a[1], a[2]) : addPatch(a[0], type, a[1], a[2], a[3]);
    };
  };
  return {
    before: build("before"),
    after: build("after"),
    instead: build("instead"),
    unpatchAll: function (caller) { unpatchCaller(fixedCaller || caller); }
  };
}

function modal(title, content, buttons) {
  var overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;";
  var box = document.createElement("div");
  box.style.cssText = "width:min(440px,90vw);background:#121212;color:#f0f1f7;border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:22px;font-family:sans-serif;";
  var head = document.createElement("div");
  head.textContent = title;
  head.style.cssText = "font-size:18px;font-weight:700;margin-bottom:10px;";
  var body = document.createElement("div");
  if (content instanceof Node) {
    body.append(content);
  } else {
    body.textContent = String(content);
  }
  body.style.cssText = "font-size:14px;color:#d0d1d7;margin-bottom:18px;white-space:pre-wrap;";
  var row = document.createElement("div");
  row.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";
  buttons.forEach(function (info) {
    var button = document.createElement("button");
    button.textContent = info.text;
    button.style.cssText = "border:0;border-radius:8px;padding:9px 16px;font-weight:700;cursor:pointer;background:" + (info.primary ? "#16b195" : "#2a2a2d") + ";color:" + (info.primary ? "#0d0d0d" : "#f0f1f7") + ";";
    button.addEventListener("click", function () {
      overlay.remove();
      if (info.run) {
        info.run();
      }
    });
    row.append(button);
  });
  box.append(head, body, row);
  overlay.append(box);
  document.documentElement.append(overlay);
}

function findPlugin(name) {
  return state.plugins.filter(function (p) { return p.id === name || p.name === name; })[0];
}

function findTheme(name) {
  return state.themes.filter(function (t) { return t.id === name || t.name === name; })[0];
}

function lazyGetters(target, table) {
  Object.keys(table).forEach(function (key) {
    var cache;
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      get: function () {
        if (cache === undefined) {
          cache = table[key]();
        }
        return cache;
      }
    });
  });
  return target;
}

function dataApi() {
  return {
    load: function (plugin, key) {
      try { return JSON.parse(storageArea("localStorage").getItem("moddiscord:" + plugin + ":" + key)); } catch (e) { return undefined; }
    },
    save: function (plugin, key, value) {
      storageArea("localStorage").setItem("moddiscord:" + plugin + ":" + key, JSON.stringify(value));
    },
    delete: function (plugin, key) {
      storageArea("localStorage").removeItem("moddiscord:" + plugin + ":" + key);
    }
  };
}

function utilsApi() {
  return {
    debounce: function (fn, wait) {
      var timer;
      return function () {
        var self = this;
        var args = arguments;
        clearTimeout(timer);
        timer = setTimeout(function () { fn.apply(self, args); }, wait || 0);
      };
    },
    extend: function (target) {
      for (var i = 1; i < arguments.length; i++) {
        Object.assign(target, arguments[i]);
      }
      return target;
    },
    className: function () { return Array.prototype.filter.call(arguments, Boolean).join(" "); }
  };
}

function createElementApi(tag, props) {
  var node = document.createElement(tag);
  Object.keys(props || {}).forEach(function (key) {
    if (key === "style" && typeof props[key] === "string") {
      node.style.cssText = props[key];
    } else if (key in node) {
      node[key] = props[key];
    } else {
      node.setAttribute(key, props[key]);
    }
  });
  for (var i = 2; i < arguments.length; i++) {
    node.append(arguments[i]);
  }
  return node;
}

function makeBdApi(pluginId, meta, instanceMode) {
  var patcher = makePatcher(instanceMode ? pluginId : null);
  var data = dataApi();
  var api = {
    version: "1.8.0",
    Webpack: Webpack,
    Patcher: patcher,
    Data: data,
    Utils: utilsApi(),
    DOM: {
      addStyle: function (name, css) { setStyle("md-css-" + pluginId + "-" + name, css); },
      removeStyle: function (name) { removeStyle("md-css-" + pluginId + "-" + name); },
      createElement: createElementApi,
      query: function (selector) { return document.querySelector(selector); },
      queryAll: function (selector) { return Array.from(document.querySelectorAll(selector)); }
    },
    UI: {
      showToast: toast,
      alert: function (title, content) { modal(title, content, [{ text: "Ok", primary: true }]); },
      showConfirmationModal: function (title, content, options) {
        var o = options || {};
        modal(title, content, [
          { text: o.cancelText || "Cancelar", run: o.onCancel },
          { text: o.confirmText || "Confirmar", primary: true, run: o.onConfirm }
        ]);
      }
    },
    Net: { fetch: function () { return window.fetch.apply(window, arguments); } },
    ContextMenu: { patch: function () {}, unpatch: function () {}, buildItem: function () {}, buildMenu: function () {}, open: function () {}, close: function () {} },
    Components: {},
    Plugins: {
      getAll: function () { return state.plugins.slice(); },
      get: findPlugin,
      isEnabled: function (name) { var p = findPlugin(name); return !!(p && p.enabled); },
      enable: function (name) { var p = findPlugin(name); if (p) { setPlugin(p.id, true); } },
      disable: function (name) { var p = findPlugin(name); if (p) { setPlugin(p.id, false); } }
    },
    Themes: {
      getAll: function () { return state.themes.slice(); },
      get: findTheme,
      isEnabled: function (name) { var t = findTheme(name); return !!(t && t.enabled); }
    },
    findModule: function (filter) { return searchModules(filter); },
    findAllModules: function (filter) { return searchModules(filter, { first: false }); },
    findModuleByProps: function () { return Webpack.getByProps.apply(null, arguments); },
    findModuleByDisplayName: function (name) { return Webpack.getByDisplayName(name); },
    injectCSS: function (name, css) { setStyle("md-css-" + pluginId + "-" + name, css); },
    clearCSS: function (name) { removeStyle("md-css-" + pluginId + "-" + name); },
    showToast: toast,
    alert: function (title, content) { api.UI.alert(title, content); },
    showConfirmationModal: function (title, content, options) { api.UI.showConfirmationModal(title, content, options); },
    loadData: data.load,
    saveData: data.save,
    getData: data.load,
    setData: data.save,
    deleteData: data.delete,
    isPluginEnabled: function (name) { return api.Plugins.isEnabled(name); },
    isThemeEnabled: function (name) { return api.Themes.isEnabled(name); },
    getPlugin: function (name) { var p = findPlugin(name); return p ? runs[p.id] : undefined; },
    ModDiscord: {
      state: function () { return state; },
      setTheme: setTheme,
      setPlugin: setPlugin,
      installLink: installLink,
      flag: flag,
      hasSettings: hasSettings,
      settings: pluginSettings
    }
  };
  lazyGetters(api, {
    React: function () { return Webpack.getByProps("createElement", "useState"); },
    ReactDOM: function () { return Webpack.getByProps("createPortal") || Webpack.getByProps("render", "findDOMNode"); }
  });
  if (instanceMode) {
    return api;
  }
  var scoped = function BdApi(name) {
    return makeBdApi(name || pluginId, meta, true);
  };
  Object.defineProperties(scoped, Object.getOwnPropertyDescriptors(api));
  return scoped;
}
