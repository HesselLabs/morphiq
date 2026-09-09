# App updates and Windows releases

MorphiQ uses the official Tauri 2 updater plugin and GitHub Releases. Image
analysis remains local/offline. The only network feature is update discovery and
installer download; no images, measurements or sessions are uploaded.

The toolbar's update button opens manual checks and the automatic-check setting.
Automatic checks default to enabled, run 10 seconds after startup and every six
hours, and can be disabled persistently. Offline failures never block analysis.
Downloading/installing requires an explicit click. An opened analysis additionally
requires confirmation that the session has been saved or is disposable.

Downloads use HTTPS and Tauri's mandatory signature verification. The application
includes only the public key. The signing private key belongs outside the repo,
in the release operator's protected storage. Losing it breaks updates for existing
installations; back it up securely. This is updater signing, not Windows Authenticode.
The official plugin is the added dependency because the existing packages and
standard library do not provide signed Tauri installer integration.

The installer restarts the app on Windows. Before installation, the app persists
the target version and release notes. It shows success only when the running
version matches the target; failures cannot masquerade as a completed upgrade.
Notes are displayed as plain text, never remote HTML. Dismissing the dialog marks
that version seen. First installations and manual installer upgrades use the
bundled localized release notes when downloaded notes are unavailable.

## Publishing

1. Update the version together in `package.json`, `src-tauri/Cargo.toml`, and
   `src-tauri/tauri.conf.json`. Update the bundled release notes in `src/lib/i18n.tsx`
   and the notes key used by `UpdateControl.tsx`. Run `pnpm install --lockfile-only`
   and `cargo check` to synchronize lockfiles as needed.
2. Run `pnpm test`, `cargo test --manifest-path src-tauri/Cargo.toml` and
   `pnpm tauri build`. Set `TAURI_SIGNING_PRIVATE_KEY` to the private-key path and
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if the key is password protected before
   building. Use a separate `CARGO_TARGET_DIR` if an existing running executable
   locks the standard build directory.
   For a key with an empty password, if the non-interactive build waits for a
   password after bundling, sign the finished installer with
   `pnpm tauri signer sign -f <private-key-path> --password= <installer.exe>`.
3. Run `node scripts/prepare-release.mjs <bundle-directory> <notes-file> <output-directory>`.
   This validates versions and generates `latest.json` and `SHA256SUMS.txt` from
   the freshly built NSIS installer and its signature.
4. Commit and push the source. Create a draft GitHub Release for that exact commit,
   upload the installer, `.sig`, `latest.json` and `SHA256SUMS.txt`, then publish it
   as the latest stable release. Do not replace a released installer's bytes.
5. Verify the public manifest at
   `https://github.com/Hessel2333/morphiq/releases/latest/download/latest.json`
   and the installer's signature/hash. Exercise a manual check in the installed app.

The initial v0.1.0 did not contain an updater, so it must be upgraded using the
v0.1.1 installer once. Versions starting with v0.1.1 support in-app updates.

Reference: https://v2.tauri.app/plugin/updater/
