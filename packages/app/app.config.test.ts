import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

// Load the copies the Expo CLI uses for prebuild, not older hoisted ones.
const requireFromExpo = createRequire(require.resolve("expo/package.json"));
const requireFromExpoCli = createRequire(requireFromExpo.resolve("@expo/cli/package.json"));
const { getPrebuildConfigAsync } = requireFromExpoCli("@expo/prebuild-config");
const { compileModsAsync } = requireFromExpoCli(
  "@expo/config-plugins/build/plugins/mod-compiler.js",
);

interface ManifestEntry {
  $: Record<string, string>;
}

async function resolveAndroidManifest() {
  const { exp } = await getPrebuildConfigAsync(__dirname, { platforms: ["android"] });
  await compileModsAsync(exp, {
    projectRoot: __dirname,
    introspect: true,
    platforms: ["android"],
    assertMissingModProviders: false,
  });
  return exp._internal.modResults.android.manifest.manifest;
}

async function resolveIosInfoPlist() {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "paseo-ios-config-"));
  try {
    const { exp } = await getPrebuildConfigAsync(__dirname, { platforms: ["ios"] });
    await compileModsAsync(exp, {
      projectRoot: root,
      introspect: true,
      platforms: ["ios"],
      assertMissingModProviders: false,
    });
    return exp._internal.modResults.ios.infoPlist;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

// Installed apps take JS updates from EAS Update. A release's version bump must not change the
// fingerprint, or its update would reach no installed app (docs/release.md, "Phones").
it("takes over-the-air updates across kumo.N releases", async () => {
  const { exp } = await getPrebuildConfigAsync(__dirname, { platforms: ["ios"] });
  expect(exp.updates?.url).toBe(`https://u.expo.dev/${exp.extra?.eas?.projectId}`);
  expect(exp.runtimeVersion).toEqual({ policy: "fingerprint" });
  expect(require("./fingerprint.config.js").sourceSkips).toContain("ExpoConfigVersions");
  expect(require("./eas.json").build.production.channel).toBe("production");
}, 30_000);

// Pairing by QR code is gone (#14), so the app must not ask for the camera.
it("asks for no camera on Android", async () => {
  const manifest = await resolveAndroidManifest();
  const camera = (manifest["uses-permission"] ?? []).filter(
    (entry: ManifestEntry) => entry.$["android:name"] === "android.permission.CAMERA",
  );
  // A library's own CAMERA is merged in at build time unless it is marked for removal.
  expect(camera.map((entry: ManifestEntry) => entry.$["tools:node"])).toEqual(["remove"]);
}, 30_000);

it("follows system rotation on Android", async () => {
  const manifest = await resolveAndroidManifest();
  const activity = manifest.application[0].activity.find(
    (entry: ManifestEntry) => entry.$["android:name"] === ".MainActivity",
  );
  expect(activity.$["android:screenOrientation"]).toBe("unspecified");
}, 30_000);

// App Review reads every purpose string and background mode against what the app does.
it("asks iOS only for what Kumo Agent uses", async () => {
  const plist = await resolveIosInfoPlist();
  expect(plist.NSCameraUsageDescription).toBeUndefined();
  for (const [key, value] of Object.entries(plist)) {
    if (key.endsWith("UsageDescription")) expect(value).toMatch(/^Kumo Agent /);
  }
  expect(plist.UIBackgroundModes ?? []).not.toContain("audio");
}, 30_000);

// Kumo Agent ships for iPhone only, so there is no iPad orientation list.
it("allows all orientations on iPhone", async () => {
  const plist = await resolveIosInfoPlist();
  const orientations = [
    "UIInterfaceOrientationPortrait",
    "UIInterfaceOrientationPortraitUpsideDown",
    "UIInterfaceOrientationLandscapeLeft",
    "UIInterfaceOrientationLandscapeRight",
  ];
  expect(plist.UISupportedInterfaceOrientations).toEqual(orientations);
  expect(plist["UISupportedInterfaceOrientations~ipad"]).toBeUndefined();
}, 30_000);

// Scene startup is the integration boundary for the iOS keyboard window.
describe("hardware keyboard scene integration", () => {
  it("installs observation after Expo creates the scene window and is idempotent", () => {
    const {
      configureHardwareKeyboardAppDelegate,
    } = require("./modules/paseo-hardware-keyboard/app.plugin.js");
    const source =
      "import Expo\nclass Scene {\n  super.scene(scene, willConnectTo: session, options: connectionOptions)\n}\n";
    const configured = configureHardwareKeyboardAppDelegate(source);
    expect(configured).toContain("import PaseoHardwareKeyboard");
    expect(configured).toContain("PaseoHardwareKeyboardWindow.observing(window)");
    expect(configured.indexOf("super.scene")).toBeLessThan(
      configured.indexOf(".observing(window)"),
    );
    expect(configureHardwareKeyboardAppDelegate(configured)).toBe(configured);
  });
});
