// Every kumo.N release bumps the app's version and build number. Those don't change the native
// code a JS update needs, so they stay out of the fingerprint: otherwise each release would get a
// new runtime version that no installed app has, and its update would reach no phone.
/** @type {import("expo/fingerprint").Config} */
module.exports = { sourceSkips: ["ExpoConfigVersions"] };
