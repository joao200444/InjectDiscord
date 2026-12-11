/**
 * @name ModDiscord Painel
 * @author ModDiscord
 * @version 2.0.0
 * @description Gaveta lateral com temas e plugins. Atalho: Ctrl+Shift+T.
 */
module.exports = class ModPanel {
  constructor() {
    this.overlay = null;
    this.drawer = null;
    this.content = null;
    this.tabs = null;
    this.openSettings = null;
    this.query = "";
    this.list = null;
    this.limit = 60;
    this.onKey = this.onKey.bind(this);
    this.render = this.render.bind(this);
  }

  start() {
    document.addEventListener("keydown", this.onKey, true);
    window.addEventListener("moddiscord:themes", this.render);
    BdApi.injectCSS("panel", this.styles());
    if (BdApi.ModDiscord.flag("panel") === "1") {
      this.open(false);
    } else {
      BdApi.showToast("ModDiscord ativo. Ctrl+Shift+T abre o painel.");
    }
  }

  stop() {
    document.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("moddiscord:themes", this.render);
    this.detach();
    BdApi.clearCSS("panel");
  }

  onKey(event) {
    const key = (event.key || "").toLowerCase();
    if (event.ctrlKey && event.shiftKey && key === "t") {
      event.preventDefault();
      event.stopPropagation();
      this.overlay ? this.close() : this.open(true);
    } else if (key === "escape" && this.overlay) {
      this.close();
    }
  }

  detach() {
    if (this.overlay) {
      this.overlay.remove();
    }
    this.overlay = null;
    this.drawer = null;
    this.content = null;
    this.tabs = null;
  }

  close() {
    BdApi.ModDiscord.flag("panel", null);
    if (!this.overlay) return;
    const overlay = this.overlay;
    overlay.classList.remove("open");
    this.overlay = null;
    this.content = null;
    setTimeout(() => overlay.remove(), 260);
  }

  tab() {
    return BdApi.ModDiscord.flag("tab") || "themes";
  }

  open(animate) {
    BdApi.ModDiscord.flag("panel", "1");
    const h = BdApi.DOM.createElement;
    const overlay = h("div", { className: "mdp-overlay" + (animate ? "" : " instant") });
    overlay.addEventListener("mousedown", (event) => {
      if (event.target === overlay) this.close();
    });
    const drawer = h("div", { className: "mdp-drawer" });
    drawer.append(this.header());
    this.tabs = h("div", { className: "mdp-tabs" });
    this.content = h("div", { className: "mdp-content" });
    drawer.append(this.tabs, this.content);
    overlay.append(drawer);
    document.documentElement.append(overlay);
    this.overlay = overlay;
    this.drawer = drawer;
    this.render();
    requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add("open")));
    setTimeout(() => overlay.classList.add("open"), 60);
  }

  header() {
    const h = BdApi.DOM.createElement;
    const head = h("div", { className: "mdp-head" });
    head.append(h("div", { className: "mdp-title", textContent: "ModDiscord" }));
    const close = h("button", { className: "mdp-close", textContent: "×", title: "Fechar (Esc)" });
    close.addEventListener("click", () => this.close());
    head.append(close);
    return head;
  }

  render() {
    if (!this.content) return;
    const h = BdApi.DOM.createElement;
    const api = BdApi.ModDiscord;
    const state = api.state();
    const current = this.tab();
    this.tabs.replaceChildren();
    [["themes", "Temas", state.themes.length], ["plugins", "Plugins", state.plugins.length]].forEach(([id, label, count]) => {
      const button = h("button", { className: "mdp-tab" + (current === id ? " on" : ""), textContent: label + " " + count });
      button.addEventListener("click", () => {
        api.flag("tab", id);
        this.openSettings = null;
        this.query = "";
        this.render();
      });
      this.tabs.append(button);
    });
    this.content.replaceChildren();
    this.content.append(this.installRow(current), this.searchRow());
    this.list = h("div", { className: "mdp-list" });
    this.content.append(this.list);
    this.renderList();
  }

  searchRow() {
    const h = BdApi.DOM.createElement;
    const input = h("input", { className: "mdp-input mdp-search", placeholder: "Buscar por nome, autor ou descrição", spellcheck: false, value: this.query });
    input.addEventListener("keydown", (event) => event.stopPropagation());
    input.addEventListener("input", () => {
      this.query = input.value;
      this.renderList();
    });
    return input;
  }

  renderList() {
    if (!this.list) return;
    const h = BdApi.DOM.createElement;
    const state = BdApi.ModDiscord.state();
    const themes = this.tab() === "themes";
    const items = themes ? state.themes : state.plugins;
    const query = this.query.trim().toLowerCase();
    const matches = items
      .filter((item) => !query || [item.name, item.author, item.description].join(" ").toLowerCase().includes(query))
      .sort((a, b) => (b.enabled - a.enabled) || a.name.localeCompare(b.name));
    this.list.replaceChildren();
    if (!matches.length) {
      this.list.append(h("div", { className: "mdp-empty", textContent: items.length ? "Nada encontrado." : "Nada instalado. Rode baixar.bat ou cole um link acima." }));
      return;
    }
    matches.slice(0, this.limit).forEach((item) => this.list.append(themes ? this.themeCard(item) : this.pluginCard(item)));
    if (matches.length > this.limit) {
      this.list.append(h("div", { className: "mdp-empty", textContent: "Mostrando " + this.limit + " de " + matches.length + ". Use a busca para filtrar." }));
    }
  }

  installRow(kind) {
    const h = BdApi.DOM.createElement;
    const row = h("div", { className: "mdp-install" });
    const hint = kind === "themes" ? "Link do tema (.theme.css)" : "Link do plugin (.plugin.js)";
    const input = h("input", { className: "mdp-input", placeholder: hint, spellcheck: false });
    const button = h("button", { className: "mdp-btn", textContent: "Instalar" });
    const submit = () => {
      const value = input.value.trim();
      if (!value) return;
      BdApi.ModDiscord.installLink(value);
      input.value = "";
    };
    button.addEventListener("click", submit);
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter") submit();
    });
    row.append(input, button);
    return row;
  }

  info(item) {
    const h = BdApi.DOM.createElement;
    const info = h("div", { className: "mdp-info" });
    const meta = [item.author && "por " + item.author, item.version && "v" + item.version].filter(Boolean).join("  ·  ");
    info.append(h("div", { className: "mdp-name", textContent: item.name }));
    if (meta) info.append(h("div", { className: "mdp-meta", textContent: meta }));
    if (item.description) info.append(h("div", { className: "mdp-desc", textContent: item.description }));
    return info;
  }

  themeCard(item) {
    const h = BdApi.DOM.createElement;
    const card = h("div", { className: "mdp-card clickable" + (item.enabled ? " active" : "") });
    const radio = h("div", { className: "mdp-radio" + (item.enabled ? " on" : "") });
    card.append(this.info(item), radio);
    card.addEventListener("click", () => BdApi.ModDiscord.setTheme(item.id));
    return card;
  }

  pluginCard(item) {
    const h = BdApi.DOM.createElement;
    const api = BdApi.ModDiscord;
    const wrap = h("div", { className: "mdp-card" });
    const top = h("div", { className: "mdp-row" });
    const controls = h("div", { className: "mdp-controls" });
    if (item.enabled && api.hasSettings(item.id)) {
      const gear = h("button", { className: "mdp-gear" + (this.openSettings === item.id ? " on" : ""), title: "Configurações", textContent: "⚙" });
      gear.addEventListener("click", () => {
        this.openSettings = this.openSettings === item.id ? null : item.id;
        this.renderList();
      });
      controls.append(gear);
    }
    if (item.locked) {
      controls.append(h("div", { className: "mdp-lock", textContent: "Sempre ativo" }));
    } else {
      const toggle = h("button", { className: "mdp-switch" + (item.enabled ? " on" : "") });
      toggle.addEventListener("click", () => api.setPlugin(item.id, !item.enabled));
      controls.append(toggle);
    }
    top.append(this.info(item), controls);
    wrap.append(top);
    if (this.openSettings === item.id) wrap.append(this.settingsBox(item.id));
    return wrap;
  }

  settingsBox(id) {
    const h = BdApi.DOM.createElement;
    const box = h("div", { className: "mdp-settings" });
    const panel = BdApi.ModDiscord.settings(id);
    if (panel instanceof Node) {
      box.append(panel);
    } else if (typeof panel === "string") {
      box.innerHTML = panel;
    } else if (panel && BdApi.ReactDOM) {
      const dom = BdApi.ReactDOM;
      if (dom.createRoot) dom.createRoot(box).render(panel);
      else if (dom.render) dom.render(panel, box);
    } else {
      box.textContent = "Sem opções.";
    }
    return box;
  }

  styles() {
    return `
      .mdp-overlay{position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,0);transition:background .25s ease;font-family:"gg sans","Noto Sans",sans-serif}
      .mdp-overlay.open{background:rgba(0,0,0,.45);backdrop-filter:blur(3px)}
      .mdp-overlay.instant,.mdp-overlay.instant .mdp-drawer{transition:none}
      .mdp-drawer{position:absolute;top:0;right:0;bottom:0;width:min(500px,94vw);display:flex;flex-direction:column;background:linear-gradient(170deg,#171717,#0b0b0b);border-left:1px solid rgba(255,255,255,.1);color:#f0f1f7;box-shadow:-30px 0 80px rgba(0,0,0,.6);transform:translateX(105%);transition:transform .28s cubic-bezier(.2,.8,.2,1)}
      .mdp-overlay.open .mdp-drawer{transform:none}
      .mdp-head{display:flex;align-items:center;justify-content:space-between;padding:20px 22px 8px}
      .mdp-title{font-size:24px;font-weight:800;letter-spacing:.3px;background:linear-gradient(90deg,#30edc5,#16b195);-webkit-background-clip:text;color:transparent}
      .mdp-close{background:none;border:0;color:#8e919b;font-size:30px;cursor:pointer;line-height:1}
      .mdp-close:hover{color:#f0f1f7}
      .mdp-tabs{display:flex;gap:6px;padding:8px 22px 0;border-bottom:1px solid rgba(255,255,255,.08)}
      .mdp-tab{background:none;border:0;border-bottom:3px solid transparent;color:#8e919b;font-weight:700;font-size:14px;padding:10px 14px;cursor:pointer;transition:color .2s,border-color .2s}
      .mdp-tab:hover{color:#d0d1d7}
      .mdp-tab.on{color:#f0f1f7;border-bottom-color:#16b195}
      .mdp-content{flex:1;overflow:auto;padding:16px 22px 28px}
      .mdp-install{display:flex;gap:8px;margin-bottom:14px}
      .mdp-input{flex:1;background:#0a0a0a;border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:10px 12px;color:#f0f1f7;font-size:14px;outline:none}
      .mdp-input:focus{border-color:#16b195}
      .mdp-btn{background:#16b195;color:#0d0d0d;border:0;border-radius:10px;padding:0 18px;font-weight:700;cursor:pointer}
      .mdp-btn:hover{background:#30edc5}
      .mdp-search{width:100%;box-sizing:border-box;margin-bottom:14px}
      .mdp-empty{color:#8e919b;font-size:14px;padding:12px 0}
      .mdp-card{padding:14px 16px;margin-bottom:10px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:12px;transition:border-color .2s,transform .2s,background .2s}
      .mdp-card:hover{border-color:rgba(22,177,149,.5)}
      .mdp-card.clickable{display:flex;align-items:center;gap:14px;cursor:pointer}
      .mdp-card.clickable:hover{transform:translateY(-1px)}
      .mdp-card.active{border-color:#16b195;background:rgba(22,177,149,.09)}
      .mdp-row{display:flex;align-items:center;gap:14px}
      .mdp-info{flex:1;min-width:0}
      .mdp-name{font-size:16px;font-weight:700}
      .mdp-meta{font-size:12px;color:#16b195;margin-top:2px}
      .mdp-desc{font-size:13px;color:#d0d1d7;margin-top:6px;opacity:.85}
      .mdp-controls{display:flex;align-items:center;gap:10px;flex:none}
      .mdp-radio{width:22px;height:22px;border-radius:50%;border:2px solid #5a5c63;flex:none;position:relative;transition:border-color .2s}
      .mdp-radio.on{border-color:#16b195}
      .mdp-radio.on::after{content:"";position:absolute;inset:3px;border-radius:50%;background:#16b195}
      .mdp-lock{font-size:12px;font-weight:700;color:#16b195;background:rgba(22,177,149,.12);padding:6px 10px;border-radius:999px}
      .mdp-gear{background:none;border:0;color:#8e919b;font-size:20px;cursor:pointer;line-height:1}
      .mdp-gear:hover,.mdp-gear.on{color:#30edc5}
      .mdp-settings{margin-top:12px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08);font-size:14px}
      .mdp-switch{position:relative;width:46px;height:26px;border-radius:999px;border:0;background:#3a3a3d;cursor:pointer;transition:background .2s;flex:none}
      .mdp-switch::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#f0f1f7;transition:transform .2s}
      .mdp-switch.on{background:#16b195}
      .mdp-switch.on::after{transform:translateX(20px)}
    `;
  }
};
