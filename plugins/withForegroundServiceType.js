const { withAndroidManifest } = require("expo/config-plugins");

module.exports = function withForegroundServiceType(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";

    const app = manifest.application[0];
    app.service = app.service ?? [];

    const name = "app.notifee.core.ForegroundService";
    let service = app.service.find((s) => s.$["android:name"] === name);
    if (!service) {
      service = { $: { "android:name": name } };
      app.service.push(service);
    }

    service.$["android:foregroundServiceType"] = "specialUse";
    service.$["tools:replace"] = "android:foregroundServiceType";
    service.property = [
      {
        $: {
          "android:name": "android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE",
          "android:value": "study_timer",
        },
      },
    ];
    return cfg;
  });
};