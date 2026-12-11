/**
 * @name SpotifyTitleDisplay
 * @author Sewsho
 * @description Replaces the artist name with the song title on Spotify statuses, with an optional setting to show both.
 * @version 1.1.2
 * @source https://github.com/sewsho/BetterDiscordAddons/blob/main/Plugins/SpotifyTitleDisplay/SpotifyTitleDisplay.plugin.js
 * @donate https://ko-fi.com/sewsho
 * @website https://github.com/sewsho/BetterDiscordAddons
 */

module.exports = (meta) => {
  const { Data, Webpack, Patcher, UI, Logger } = BdApi;

  // -- Config -- //

  const config = {
    changelog: [
      {
        title: "Tooltip Fix | v1.1.2",
        type: "fixed",
        items: ["Hovering a cut-off Spotify status now shows the full song title in a tooltip."],
      },
      {
        title: "Maintenance Update | v1.1.1",
        type: "improved",
        items: ["Improved startup error handling and notifications."],
      },
      {
        title: "Artist Update | v1.1.0",
        type: "added",
        items: ["Added an optional setting to show the artist name after the song title."],
      },
      {
        title: "Initial Release",
        type: "added",
        items: ["Shows song title instead of artist name in Spotify statuses."],
      },
    ],
    settings: [
      {
        type: "switch",
        id: "showArtist",
        name: "Include Artist",
        note: 'Display the artist name after the song title, e.g. "Song Title — Artist".',
        value: false,
      },
    ],
  };

  // -- Settings -- //

  function loadSettings() {
    const saved = Data.load(meta.name, "settings") ?? [];
    for (const setting of config.settings) {
      const match = saved.find((s) => s.id === setting.id);
      if (match) setting.value = match.value;
    }
  }

  function saveSettings() {
    Data.save(meta.name, "settings", config.settings);
  }

  function getSettingValue(id, fallback = false) {
    return config.settings.find((s) => s.id === id)?.value ?? fallback;
  }

  function handleSettingChange(_, id, value) {
    const setting = config.settings.find((s) => s.id === id);
    if (setting) setting.value = value;
    saveSettings();
  }

  // -- Changelog -- //

  function showChangelog() {
    const lastVersion = Data.load(meta.name, "version");
    if (lastVersion !== meta.version) {
      UI.showChangelogModal({
        title: meta.name,
        subtitle: meta.version,
        changes: config.changelog,
      });
      Data.save(meta.name, "version", meta.version);
    }
  }

  // -- Activity Logic -- //

  function isSpotifyActivity(activity) {
    return activity?.type === 2 && activity?.name === "Spotify";
  }

  function buildDisplayText(activity) {
    const title = activity.details;
    if (!title) return null;

    const artist = activity.state;
    if (getSettingValue("showArtist", false) && artist) return `${title} \u2014 ${artist}`;
    return title;
  }

  // -- Patching -- //

  function patchActivityTextModule() {
    const [ActivityTextModule, key] =
      Webpack.getByStrings("status_display_type", { withKey: true }) ?? [];

    if (!ActivityTextModule) {
      Logger.error(`${meta.name}: Could not find ActivityTextModule.`);
      return false;
    }

    Patcher.after(meta.name, ActivityTextModule, key, (_, args, ret) => {
      const activity = args[0];
      if (!isSpotifyActivity(activity)) return;

      const text = buildDisplayText(activity);
      if (!text) return;

      return { ...ret, text, tooltip: text };
    });

    Logger.info(`${meta.name}: ActivityTextModule patched successfully.`);
    return true;
  }

  function patchActivityStatusModule() {
    const [ActivityStatusModule, key] =
      Webpack.getByStrings("hideIcon", "hideText", "canTruncate", "aria-label", {
        withKey: true,
      }) ?? [];

    if (!ActivityStatusModule) {
      Logger.error(`${meta.name}: Could not find ActivityStatusModule.`);
      return false;
    }

    Patcher.after(meta.name, ActivityStatusModule, key, (_, [props], ret) => {
      if (!isSpotifyActivity(props?.activity) || !ret?.props?.text) return;
      ret.props.tooltipText = ret.props.text;
    });

    Logger.info(`${meta.name}: ActivityStatusModule patched successfully.`);
    return true;
  }

  // -- Lifecycle -- //

  return {
    start() {
      loadSettings();
      showChangelog();

      if (patchActivityTextModule() && patchActivityStatusModule())
        Logger.info(`${meta.name} v${meta.version} has started successfully.`);
      else
        UI.showToast(`${meta.name}: Failed to start. Please check the console for error details.`, {
          type: "error",
          timeout: 5000,
        });
    },

    stop() {
      Patcher.unpatchAll(meta.name);
      Logger.info(`${meta.name} v${meta.version} has stopped successfully.`);
    },

    getSettingsPanel() {
      return UI.buildSettingsPanel({
        settings: config.settings,
        onChange: handleSettingChange,
      });
    },
  };
};
