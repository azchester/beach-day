"use strict";

module.exports = {
  appId: "com.snapdly.beachday",
  appName: "Snapdly",
  webDir: "mobile/www",
  loggingBehavior: "none",
  server: {
    iosScheme: "capacitor",
    androidScheme: "https"
  },
  plugins: {
    SnapdlyQueueCipher: { backendOrigin: process.env.SNAPDLY_API_ORIGIN || "https://pilot.example.test" }
  },
  android: { allowMixedContent: false },
  ios: { preferredContentMode: "mobile" }
};
