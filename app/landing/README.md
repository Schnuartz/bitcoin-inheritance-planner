# Android download site

[English](https://bitcoininheritance.app/) · [Deutsch](https://bitcoininheritance.app/de/) · [Zapstore](https://zapstore.dev/apps/com.clavastack.inheritanceplanner)

The two pages reuse the ClavaStack landing component, translations and layout. The standalone build uses the planner symbol, one interactive phone preview, localized app screenshots and PDF examples, and links to the web planner and other ClavaStack tools. It adds a fixed version, a direct APK, checksums, a Zapstore link, and separate German and English release films. Changing this folder has no effect on the Android package.

## Build and deploy

Use Node 22.20 or newer, Git, tar and the Cloudflare CLI. The site build uses the ClavaStack website checkout next to this repository. Set `CLAVASTACK_SOURCE` to override the checkout path. The revision is pinned in `clavastack.mjs`. Its Git objects and the website's React, React DOM and esbuild packages must be available locally. The builder reads Git objects directly, so it leaves the checkout unchanged.

Run these commands from `app/landing`.

```sh
node --test video.test.mjs
node build.mjs
cf deploy --prebuilt --dry-run
cf deploy --prebuilt
```

The build downloads the versioned APK from GitHub. To build from a local APK, use `node build.mjs path/to/app-release.apk`. Supply the English and German films in `media/trailer.mp4` and `media/trailer-de.mp4` or the builder retrieves them from the live site. Both films and the APK are checked against SHA-256 before deployment. The generated Worker handles range requests for the two MP4 files so the video player can seek. All other paths use static assets.

## Release checklist

1. Confirm the GitHub release, package ID, version code and signing certificate with Android build tools. Verify the APK against the release checksum.
2. Update the version and APK hash in `build.mjs` and both current paths in `_redirects`. Keep old versioned URLs pointing to their exact GitHub release. Review the text and links. Refresh `media/screens` and `media/examples` with demo data only. Keep the existing certificate unless an intentional signing change has been planned.
3. Build, test both languages and deploy. Download from `/download` on both hosts and compare the file with the signed release.
4. Check the public Zapstore entry with `zsp check` at the repository root. The catalog follows the GitHub release source in `zapstore.yaml`. The app owner signs with a remote Nostr signer. Keep all keystores and signer credentials outside the repository.
