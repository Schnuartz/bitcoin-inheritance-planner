# TODO – Nachlass-Tool (ClavaStack)

## Erledigt
- [x] Offline-Modus-Schalter (am Anfang) – schaltet sensible Eingaben frei.
- [x] BIP85 (globale Frage + pro Software-Wallet: Quell-Seed + Index).
- [x] Multisig (mehrere möglich, M-von-N, eigene Seeds zuordnen, externe Cosigner; im Offline-Modus
      Cosigner-xPub + Wallet-Descriptor eintippbar; Descriptor wird groß ins PDF gedruckt).
- [x] **Wallet-Descriptor → QR-Code:** Descriptor wird als Klartext- und BC-UR-QR ins PDF gedruckt,
      inklusive Kurzerklärung.
- [x] **Descriptor → Fingerprints:** Master-Key-Fingerprints werden aus dem Descriptor gelesen und
      als BitSquiggles zum Abgleich dargestellt.
- [x] **Watch-Only-QR aus xpub:** xpub/zpub/yPub usw. erzeugt einen Watch-Only-QR im PDF.
- [x] **Offline-Modus:** Fingerprint, Derivation Path, xPub und Descriptor können direkt eingegeben
      werden (statt nur handschriftlicher Linien).

## Nice-to-have / später
- [ ] **SLIP39/Shamir Secret Sharing:** siehe GitHub-Issue #2.
- [ ] **Anti-Phishing-Wörter pro Gerät/Smartcard** direkt vorausgefüllt erfassen (aktuell
      handschriftlich im PDF).
- [ ] **QR-Import von öffentlichen Wallet-Exports** (xpub, Descriptor, Adressen) aus dem
      Branch `fix/fingerprint-unencrypted-save` in master übernehmen und fachlich prüfen
      (insbesondere BIP85-/Spark-Katalogeinträge).
