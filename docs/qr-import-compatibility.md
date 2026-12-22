# Public wallet import compatibility

The **Scan / import** button accepts camera QR frames, QR images, TXT/JSON export files and pasted export text. A multi-account export opens a choice of accounts; the importer never silently picks the first key. Import is local, with no network service or CDN. The same source is bundled into the website and Capacitor apps.

## Specter DIY and Specter Desktop

The implementation was compared with the public export code in these revisions:

- [Specter DIY `a30247d`](https://github.com/cryptoadvance/specter-diy/tree/a30247dd0f04f70449fbd8181989e0ce73f05834): `src/apps/xpubs/xpubs.py`, `src/apps/xpubs/screens.py`, `src/apps/wallets/wallet.py`, `src/qrencoder.py` and `src/apps/compatibility.py`.
- [Specter Desktop `be2ac91`](https://github.com/cryptoadvance/specter-desktop/tree/be2ac91f5a5f0024425bf541ebf2a0d3652975f1): `wallet/wallet.py`, `key.py`, `devices/specter.py` and `templates/includes/qr-code.html`, under `src/cryptoadvance/specter/`.

| Format | Import behavior |
| --- | --- |
| Bare xpub/tpub and SLIP-132 ypub/zpub/Ypub/Zpub/upub/vpub/Upub/Vpub | Base58Check and public key marker checked; spelling and case retained |
| `[fingerprint/path]xpub` | Origin retained; seed wallet fingerprint and derivation fields filled automatically |
| Specter DIY account TXT, including multiple accounts | Each origin/key becomes a selectable entry |
| Specter DIY generic/Coldcard account JSON | Master key and BIP44/49/84/86/48 account entries selectable |
| Specter DIY wallet JSON `{label, descriptor, branches?}` | Descriptor and additional branches retained |
| Specter Desktop compact account map `{label, blockheight, descriptor, devices}` | Public descriptor retained; wallet name used in the choice |
| Specter Desktop full wallet JSON with `recv_descriptor`, `change_descriptor`, `keys` | Both descriptors retained; public keys can also be selected for an xPub field |
| Specter `addwallet NAME&DESCRIPTOR` | Wallet name and descriptor read as data; no command is executed |
| Coldcard/BlueWallet coordination TXT with `Name`, `Policy`, `Format`, `Derivation` and fingerprint/key lines | Converted to the equivalent public multisig descriptor |
| Plain descriptor, including Miniscript, Taproot and `{0,1}` / `<0;1>` branches | Preserved as supplied; supplied BIP-380 checksum verified |
| Bitcoin address / BIP21 `bitcoin:ADDRESS?...` | Base58Check or Bech32/Bech32m checked; address imported without payment parameters |

Mainnet and testnet public keys and Bitcoin addresses are accepted. The importer documents public wallet data; it does not derive addresses, evaluate spending policies, sign transactions, or establish that a given wallet belongs to the user. Structural and checksum checks are not a complete Bitcoin Core/Miniscript policy validation.

Seed phrases, WIF/private extended keys, transaction PSBTs, Liquid confidential wallet exports and whole Specter ZIP backups are outside this public Bitcoin wallet import. They are not imported as public wallet descriptors. BIP-329 transaction/address labels and transaction history are not mapped to inheritance-plan fields.

## QR transport

- Static text QR and static Base64 wrapping public export text.
- Specter `p1ofN ...` text/Base64 parts: duplicates, out-of-order parts and progress supported.
- Legacy BCUR `UR:BYTES/...` with optional hash and `1OFN` parts: Bech32 transport and SHA-256 message checksums verified. Test fixtures were produced by Specter DIY's `bcur.py` encoder.
- BC-UR v2 Bytewords and fountain animation, including mixed fountain fragments: `bytes`, public `crypto-hdkey`/`hdkey`, `crypto-output`, `crypto-account`, `output-descriptor` and `account-descriptor`.
- Public registry conversion retains origin, network, public chain code, child path and descriptor placeholders. Private-key registry values are rejected.

Specter DIY's current xPub screen uses plain text, optionally with origin and SLIP-132. Its wallet export screen uses JSON. The PSBT QR transport choices in the firmware are not wallet export formats; the planner does not accept a PSBT as a wallet.

Limits: 128 KiB decoded export, 256 selectable entries, 512 multipart fragments, 4,096 distinct fountain frames, 20 MiB per QR image. JSON files are limited to 128 KiB. Conflicting fragments are rejected; use **Restart** when changing the source QR. Images of multiple animation frames can be selected together. Camera requires HTTPS or localhost and user permission. Images/files remain available after camera denial. Animated GIF upload is not treated as a full video; use the live camera or separate frame images.

## Preservation and PDF

Normal seed/passphrase wallets have one public key, derivation path, scanner and QR preview per sub-account and address format in the existing offline-data mode. Imported origins fill the shared seed fingerprint and the selected account's derivation path. Each key is printed with its account in the PDF. An older wallet-wide xPub migrates once to account #0 of the first documented address format; it is not duplicated to other accounts. Keys are not derived automatically. Reducing the visible account count retains hidden keys for when the account is shown again.

Descriptor import controls are available for multisig and Liana. Imported branches survive saving/loading a plan and are printed separately as text and QR codes. Receive/change branches are never guessed or rewritten. A receive-only export remains receive-only unless the source contains another branch. Importing a descriptor does not automatically replace the wizard's manually documented signing devices or thresholds. Legacy descriptors previously stored on ordinary seed wallets remain in saved JSON but are no longer offered as ordinary-wallet input fields or printed there.

OpenDime has a separate public-address field and address scanner; the address appears as text and QR in its PDF device section. No seed or xPub is assumed for OpenDime.

## Verification and rebuild

`node --test "app/tests/*.test.mjs"` includes public-key, address and descriptor checksums, Specter JSON/TXT cases, origin metadata, mixed fountain fragments, legacy BCUR, inconsistent parts and input limits. Browser checks additionally use real generated QR images and a simulated camera, exercise account selection and all descriptor destinations, and verify camera cleanup and PDF content. A physical Specter device and native Android/iOS camera permission flow have not been tested in this environment.

Runtime assets are checked in, so normal website/app builds need no QR build dependencies. To regenerate the BC-UR bundle:

```sh
cd tools/qr-import
npm ci --ignore-scripts
npm run build
```

The lockfile pins build dependencies. `generate-fixtures.mjs` regenerates public-only UR fixtures; legacy fixtures in the checked-in JSON come from Specter DIY's Python encoder. No real wallet secrets are included.

Licenses: [jsQR Apache-2.0](../assets/vendor/jsQR-LICENSE.txt), [BC-UR bundle and dependency notices](../assets/vendor/wallet-qr-NOTICE.txt). The descriptor checksum follows [Bitcoin Core's MIT-licensed test implementation](https://github.com/bitcoin/bitcoin/blob/master/test/functional/test_framework/descriptors.py).
