# Release

kumo-agent ships two ways: a GitHub Release that Kumo computers install, and the Kumo Agent iPhone
app. Nothing is published to npm or a website, and there are no release workflows: a release is
five steps, run by hand from `main`.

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

4. **Point Kumo at it.** Set `KUMO_AGENT_VERSION` on Kumo's staging control plane, check
   kumo-agent on a staging computer, then set it on prod:

   ```bash
   fly secrets set --app kumo-control-staging KUMO_AGENT_VERSION=X.Y.Z-kumo.N
   fly secrets set --app kumo-control KUMO_AGENT_VERSION=X.Y.Z-kumo.N
   ```

   Each computer's updater, `kumo-update`, checks every 5 minutes and at boot, installs all seven
   tarballs from the release in one `npm install`, and restarts kumo-agent once no agent is working
   on it (or at its next start). Rolling back is setting the older version.

5. **Phones.** Every release gets the computer packages above. Phones get it in one of two ways.
   From `packages/app`, compare this checkout with the build the App Store serves now (its EAS
   build ID is in `npx eas-cli build:list --platform ios`, matched by build number to App Store
   Connect; not a newer build still in review):

   ```bash
   npx eas-cli fingerprint:compare --build-id <live build id> --environment production
   ```

   - **The fingerprints match: only JavaScript changed.** Rebuild the workspace packages the app
     bundles from (an EAS build does this itself; a local update doesn't), then publish an
     over-the-air update. Installed apps download it at launch and run it from their next cold
     start.

     ```bash
     npm --prefix ../.. run build:app-deps
     npx eas-cli update --channel production --environment production --platform ios --message "X.Y.Z-kumo.N"
     ```

   - **They differ: native code changed** (a permission, a native module, an Expo SDK upgrade, a
     config plugin). An update would reach no phone, because no installed app has that
     fingerprint. Build and submit, then send the build for App Review in App Store Connect:

     ```bash
     npx eas-cli build -p ios --profile production
     npx eas-cli submit -p ios --latest
     ```

   `npx eas-cli update:rollback` undoes a bad update. An update may fix bugs and polish what is
   there. A new feature, or anything that changes what the app is for, ships as a build through
   review (App Review Guidelines 2.5.2; Apple Developer Program License Agreement 3.3.1(B)).

## Mobile

The app's runtime version is a fingerprint of its native code (`runtimeVersion` in
`packages/app/app.config.js`). `packages/app/fingerprint.config.js` keeps the version, build
number and package scripts out of it, so a release's bump alone never strands installed apps, and
leaves out the grammars pod install generates only on the build machine, so a local `eas update`
computes the same runtime version as the build. Phones and computers
update on their own schedules, so a new app must work with an older kumo-agent server and the
other way round.
