// Which builds an over-the-air update may reach (docs/release.md, "Phones"). The fingerprint must
// change only when native code does: otherwise a release gets a runtime version no installed app
// has, and its update reaches no phone.
/** @type {import("expo/fingerprint").Config} */
module.exports = {
  // Every kumo.N bumps the version and build number, and scripts change for tooling; neither
  // changes the native code an update needs.
  sourceSkips: ["ExpoConfigVersions", "PackageJsonScriptsAll"],
  // Pod install writes the markdown grammars here on the build machine only, so a fingerprint
  // computed locally for `eas update` would never match the build's.
  ignorePaths: ["../react-native-enriched-markdown/cpp/highlight/vendor/generated-*/**/*"],
  // The markdown podspec reads this block to decide which grammars it compiles in.
  extraSources: [
    {
      type: "contents",
      id: "enriched-markdown",
      contents: JSON.stringify(require("./package.json")["enriched-markdown"]),
    },
  ],
};
