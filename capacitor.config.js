"use strict";

module.exports = {
  appId: "com.snapdly.app",
  appName: "snapdly",
  webDir: "mobile/www",
  loggingBehavior: "none",
  server: {
    iosScheme: "capacitor",
    androidScheme: "https"
  },
  plugins: {
    SnapdlyGoogleSignIn: { backendOrigin: process.env.SNAPDLY_API_ORIGIN || "https://pilot.example.test" },
    SnapdlyQueueCipher: { backendOrigin: process.env.SNAPDLY_API_ORIGIN || "https://pilot.example.test" }
  },
  android: { allowMixedContent: false },
  ios: { preferredContentMode: "mobile" }
};
