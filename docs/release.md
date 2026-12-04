# Release

kumo-agent ships two ways: a GitHub Release that Kumo's app catalogue installs on computers, and
the Kumo Agent iPhone app. Nothing is published to npm or a website, and there are no release
workflows: a release is five steps, run by hand from `main`.

## Version

Releases are `X.Y.Z-kumo.N`: `X.Y.Z` is the Paseo version the fork started from, and `N` counts
kumo-agent releases on it. Upstream never publishes a `-kumo.N` version, so npm can never swap in
upstream code. Natively it numbers like a beta of `X.Y.Z` (`packages/app/native-release-version.js`).

## Steps

1. **Bump the version** on a branch from `main`, then open a PR, have it reviewed and merge it:

   ```bash
   npm version X.Y.Z-kumo.N --no-git-tag-version --ignore-scripts
   node scripts/sync-workspace-versions.mjs
   npm install --package-lock-only --ignore-scripts
   ```

   Every changed line is the old version swapped for the new one, and no file names the old one.

2. **Pack the seven packages** from the merged `main` with `node_modules/.bin` on `PATH`:
   `highlight`, `relay`, `protocol`, `client`, `plugin`, `server` and `cli`.

   ```bash
   for w in highlight relay protocol client plugin server cli; do
     npm pack --workspace=@getpaseo/$w --pack-destination <dir>
   done
   ```

   The server's `prepack` builds the web UI and copies the built-in plugins into the tarball. If any
   pack fails, stop: nothing has been published yet.

3. **Publish the GitHub Release** `vX.Y.Z-kumo.N` on that commit with all seven tarballs attached:

   ```bash
   gh release create vX.Y.Z-kumo.N <dir>/*.tgz --repo shyamhq/kumo-agent --target <sha>
   ```

   Check that the server and CLI tarballs download.

4. **Point Kumo at it.** Set `version` in the kumo-agent row of Kumo's app catalogue (`PUT
/admin/box-apps` on the control plane, staging first) and read it back. Its install line installs
   all seven tarballs from the release in one `npm install`. A computer picks the new version up
   when its owner presses Update in the Apps window.

5. **Phones.** Every release gets the computer packages above. Phones get it in one of two ways,
   from `packages/app`, and `npx eas-cli fingerprint:compare` says which:
   - **Only JavaScript changed** (the fingerprint matches the build in the App Store): publish an
     over-the-air update. Installed apps download it on launch and run it on the next launch.

     ```bash
     npx eas-cli update --channel production --platform ios --message "X.Y.Z-kumo.N"
     ```

   - **Native code changed** (a permission, a native module, an Expo SDK upgrade, a config plugin):
     an update would reach no phone, because no installed app has that fingerprint. Build and
     submit, then send it for App Review in App Store Connect:

     ```bash
     npx eas-cli build -p ios --profile production
     npx eas-cli submit -p ios --latest
     ```

   A bad update is undone with `npx eas-cli update:rollback`. Apple allows JavaScript updates
   that fix and improve the app; one that changes what the app is for, or needs a new permission,
   goes through review as a build.

## Mobile

The app's runtime version is a fingerprint of its native code (`runtimeVersion` in
`packages/app/app.config.js`); `packages/app/fingerprint.config.js` keeps the version and build
number out of it, so a release's bump alone never strands installed apps. Phones and computers
update on their own schedules, so a new app must work with an older kumo-agent server and the
other way round.
