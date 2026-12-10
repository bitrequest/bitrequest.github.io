# Security Policy

Bitrequest is a non-custodial, client-side cryptocurrency payment tool. Wallet
seeds and keys are generated and held on the user's own device; Bitrequest never
operates a server that holds user funds or secrets. Because of this, the security
of a Bitrequest deployment depends both on the application code and on how and
where each user runs and backs it up.

We take security seriously and welcome reports from the community.

## Reporting a vulnerability

Please report suspected vulnerabilities **privately**. Do not open a public
GitHub issue, pull request, or forum/social post for a security matter, as that
exposes users before a fix is available.

- **Email:** security@bitrequest.io
- Please include: a description of the issue, the affected component (app,
  payment proxy, WebSocket server, or a specific coin/backend), steps to
  reproduce or a proof of concept, and the version, commit, or URL you tested.

Please give us a reasonable opportunity to investigate and release a fix before
any public disclosure. We will not pursue legal action against researchers who
act in good faith, avoid privacy violations and service disruption, and do not
access, modify, or exfiltrate data that is not their own.

## What to expect

- **Acknowledgement** of your report as soon as we are able. Bitrequest is
  maintained by a single developer, so response times vary; please allow time
  before following up.
- An assessment of the report, and where valid, a fix and a coordinated
  disclosure timeline agreed with you.
- Credit for the report if you would like it, once a fix is released.

## Scope

In scope:

- The Bitrequest web application (`bitrequest.github.io` / `bitrequest.web.app`)
  and its libraries.
- The PHP payment proxy and the Node.js WebSocket server in this repository.
- The official iOS and Android wrappers.

Examples of relevant issues: cross-site scripting or injection, flaws in address
derivation or payment detection that could misattribute or miss a payment,
weaknesses in how encrypted data is handled, request forgery or SSRF in the
proxy, and authentication or origin-validation flaws.

Out of scope:

- Third-party services the app talks to (block explorers, indexers, RPC nodes,
  Lightning backends, image CDNs). Report those to the service concerned.
- Vulnerabilities that require a device already compromised by malware, a
  physically compromised or rooted/jailbroken device, or a user's own
  compromised cloud/backup account. See "Threat model" below.
- Social engineering, phishing of users, and issues in outdated forks or
  modified builds.

## Threat model and user responsibility

Bitrequest is designed to run without a trusted server, including offline and
directly from local files. This has security implications users should
understand:

- **Seed storage.** A wallet seed created in the app is stored in the browser's
  local storage on the user's device, encrypted under a key derived from the
  stored PIN hash; a PIN must be set before a seed can be stored. This keeps
  the seed out of plain sight, but anyone who can read the app's browser
  storage (device access, malware, a copied browser profile) can decrypt it
  without knowing the PIN. The PIN is a convenience gate for the app's own
  screens; it is **not** a substitute for full-disk encryption, a locked
  device or a hardware wallet and should not be
  relied on to protect large balances. Bitrequest is intended for point-of-sale
  use with modest balances. For significant holdings, use a dedicated hardware
  wallet.

  On Android devices with a platform authenticator (tested in Chrome and
  Brave), the user can opt in to biometric seed encryption. The seed is then
  encrypted under a random key that is wrapped with a secret from a passkey
  (WebAuthn PRF) held by the device, so a copy of the browser storage alone no
  longer decrypts it. The PIN stays as the app lock and is asked before any
  screen that reveals the secret phrase or private keys. This does not protect
  against someone who controls the unlocked device and can pass the biometric
  check, and the passkey is not part of any backup: if it is lost or deleted,
  the written seed phrase is the only way back in. Desktop and iOS keep the
  PIN-based encryption. See `docs/seed_passkey.md`.
- **Backups.** Backup files never contain the wallet seed or private keys. The
  only backup of a seed is the written seed phrase itself, which the app
  requires the user to verify. Backup files are always encrypted: with a one-way
  hash of the seed phrase when one exists (restoring on another device then
  requires entering that phrase), and otherwise with a key derived from the
  user's PIN, which the app requires before a backup can be created or shared.
  The seed-derived backup key is cached on the device so backups also work
  while a passkey-encrypted seed is locked. It opens backups but cannot spend
  funds or be turned back into the phrase. Backups made with the older scheme
  (encrypted with the phrase itself) still restore. A PIN-encrypted backup
  can be brute-forced offline by anyone who obtains the file (a 4-digit PIN has
  10,000 possibilities), and backups do contain payment history, receiving
  addresses, extended public keys, and any API keys the user has configured —
  so backup files should still be kept private. Importing a backup or team
  invite never overwrites the device's encrypted seed or lock state, so a
  crafted file cannot replace them. A team invite does carry the manager's
  PIN (hashed), so a cashier device can be unlocked by the team manager.
- **Shared files.** Backups, team invites, and CSV exports can optionally be
  shared through a payment proxy. Shared files are stored encrypted on the
  proxy and are deleted after one week. Shared backups use the same seed- or
  PIN-based encryption as local backup files. Team invites and CSV exports are
  encrypted with key material carried in the app and the share link: this
  protects cached files from casual inspection on the proxy, but anyone who
  holds a share link can decrypt the file it points to. Treat a share link as
  the file itself.
- **Device integrity.** Bitrequest cannot protect secrets on a device that is
  already compromised by malware or physically controlled by an attacker. Keep
  the operating system and browser current.
- **Self-hosting and forks.** Users who self-host the app or run a modified
  build are responsible for the integrity of what they deploy.

## Supported versions

Bitrequest is a rolling release; security fixes are applied to the current
version of the app and the published mobile wrappers. There is no long-term
support for older versions or forks. Always run the latest version.
