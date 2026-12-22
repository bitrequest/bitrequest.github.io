[<img src="https://developer.apple.com/app-store/marketing/guidelines/images/badge-download-on-the-app-store.svg" height="50">](https://apps.apple.com/app/id1484815377)
[<img src="https://upload.wikimedia.org/wikipedia/commons/7/78/Google_Play_Store_badge_EN.svg" height="50">](https://play.google.com/store/apps/details?id=io.bitrequest.app)

## Bitrequest

Create and share cryptocurrency payment requests. Non-custodial, privacy-focused app for accepting crypto payments — in-store or online.

Bitrequest is a **payment observer**, not a payment processor: payments go straight from your customer's wallet to yours, and the app only verifies on-chain that they arrived. Nothing to custody, nothing to freeze, no one to ask permission.

[bitrequest.io](https://bitrequest.io)

## Use Cases

### Point of Sale
Accept crypto payments at your shop, market stall, or business. Get instant payment notifications and generate receipts.

### Share Payment Requests
Send payment requests to friends or customers via link, QR code, or NFC. Lock amounts to fiat value to avoid volatility.

### E-commerce
Integrate crypto checkout into your online store.  
[woocommerce](https://github.com/bitrequest/bitrequest-woocommerce)

---

## Supported Cryptocurrencies

- **Bitcoin** — Including Lightning Network (LND, Core Lightning, LNbits, Spark, NWC, LNURL, Boltcard/NFC)
- **Ethereum** — L2 networks: Base, Arbitrum, Polygon, BSC, and ERC-20 tokens
- **Litecoin**
- **Monero** — Private payments with view-key scanning. POS payments are detected on your own device; shared requests use a light wallet server (you can set your own)
- **Kaspa**
- **Bitcoin Cash**
- **Dogecoin**
- **Dash** — With InstantSend
- **Nano** — Instant and feeless
- **Nimiq**

---

## Features

### Requests
- Create payment requests in crypto or fiat (170+ currencies)
- Share via URL, QR code, or NFC
- Request history, receipts, and CSV export

### Addresses
- Manage multiple wallet addresses per currency
- Generate addresses from seed phrase
- Random address selection for privacy

### Settings
- Real-time exchange rates (170+ fiat currencies)
- 8 languages: English, Dutch, French, Spanish, German, Chinese, Hindi, Japanese
- PIN protection with Admin/Cashier modes
- Optional biometric seed encryption on Android (passkey), PIN stays the app lock
- Team invites: set up cashier devices with your public keys only, never your seed or PIN
- Encrypted backup to file or Google Drive
- Connect your own nodes for full control

---

## Privacy & Security

- **Payment observer** — Bitrequest is never in the money flow; it observes the blockchain to verify payments, it doesn't process them
- **Non-custodial** — Your keys stay on your device. Your seed phrase is encrypted there and never included in backups
- **Open source** — Fully auditable code
- **No account required**
* [Privacy / Disclaimer](https://github.com/bitrequest/bitrequest.github.io/wiki/Privacy)
* [Security policy](docs/SECURITY.md)

---

## Install

- **Web:** Visit [bitrequest.io](https://bitrequest.io) and install as app
- **iOS:** [App Store](https://apps.apple.com/app/id1484815377)
- **Android:** [Google Play](https://play.google.com/store/apps/details?id=io.bitrequest.app)

---

## Related

- [Wiki & Documentation](https://github.com/bitrequest/bitrequest.github.io/wiki)
- [Architecture](docs/architecture.md) and [design decisions](docs/DECISIONS.md)
- [Adding a coin](docs/add_coin_guide.md) and [translating the app](docs/translate_prompt.md)
- [Seed passkey (biometric) encryption](docs/seed_passkey.md)
- [bip39-utils-js](https://github.com/bitrequest/bip39-utils-js) — HD wallet library
- [crypto-utils-js](https://github.com/bitrequest/crypto-utils-js) — Crypto utilities
- [xmr-utils-js](https://github.com/bitrequest/xmr-utils-js) — Monero utilities

---

## License

AGPL-3.0

* [Terms and conditions](https://github.com/bitrequest/bitrequest.github.io/wiki/Terms-and-conditions)
