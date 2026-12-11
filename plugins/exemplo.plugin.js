/**
 * @name Exemplo BD
 * @author ModDiscord
 * @version 1.0.0
 * @description Plugin no formato do BetterDiscord usando Webpack, Patcher e Data para testar a compatibilidade.
 */
module.exports = class ExemploBD {
  start() {
    const react = BdApi.React;
    const dispatcher = BdApi.Webpack.getByProps("subscribe", "dispatch");
    const store = BdApi.Webpack.getStore("UserStore");
    this.info = {
      react: !!(react && react.createElement),
      dispatcher: !!dispatcher,
      userStore: !!store,
      user: store && store.getCurrentUser ? !!store.getCurrentUser() : false
    };
    BdApi.Data.save("ExemploBD", "visto", Date.now());
    const target = { dizer: (nome) => "oi " + nome };
    this.unpatch = BdApi.Patcher.after("ExemploBD", target, "dizer", (_, args, ret) => ret + "!");
    this.patched = target.dizer("mundo");
    BdApi.UI.showToast("ExemploBD: " + JSON.stringify(this.info) + " patch=" + this.patched, { type: "success" });
  }

  stop() {
    if (this.unpatch) this.unpatch();
    BdApi.Patcher.unpatchAll("ExemploBD");
  }
};
