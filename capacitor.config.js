"use strict";

module.exports = {
  appId: "com.snapdly.beachday",
  appName: "Snapdly",
  webDir: "mobile/www",
  server: {
    iosScheme: "capacitor",
    androidScheme: "https"
  },
  android: { allowMixedContent: false },
  ios: { preferredContentMode: "mobile" }
};
