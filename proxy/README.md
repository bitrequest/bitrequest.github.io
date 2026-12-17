# API / Lightning Proxy README

## Update

Replace the 'v1' folder, making sure to leave the config.php file intact.

## API Proxy

* Control your own keys and request limits.
* Host this folder on your webserver as your personal API proxy.
* Enter your API keys in the config.php file.
* In the Bitrequest app, go to Settings -> Advanced -> API Proxy and connect to your webserver.

## URL Shortener

* Use your webserver for your personal shortlinks.
* In the Bitrequest app, go to Settings -> Advanced -> URL Shortener and connect to your proxy server.

## Lightning RPC Proxy

* Connect your Lightning node to the Bitrequest app securely.
* Host this folder on your webserver as your personal Lightning RPC proxy.
* Enter your Lightning host and keys in the config.php file.
* In the Bitrequest app, go to Currencies -> Bitcoin -> Settings -> Lightning Network and connect to your webserver.
* Select your Lightning implementation.
* Spark requires only an identity key — no node or host needed.
* NWC requires only a connection URI — no node or host needed.

## Shared files

Team invites, shared backups and CSV exports are stored encrypted on the proxy and deleted after one week (cache folder "1w"). Anyone holding the share link can decrypt the file it points to.

## Folder permissions

(For Nginx) you might have to chmod the following api folders to 755 (or 775 if the web server group needs write access) in order to cache files: "v1" (or pre-create "v1/cache"), "ln/api" and "inv/api".

(For Nginx) the cache folders hold Lightning node credentials and must not be served. Apache is covered by `v1/.htaccess`; Nginx ignores that file, so add this to your server block:

```nginx
location ~ /cache/ {
    deny all;
    return 403;
}
```

## Lightning Setup:

### Connect:

* **LND:** host: {REST host}, key: {Invoice Macaroon (hex)}
* **core-lightning:** host: {API host}, key: 'Invoice Rune'
* **LNbits:** host: {API host}, key: 'Invoice/read key'
* **Spark:** key: {Identity public key (66 hex, compressed)} — no host required. The app takes your Spark address (spark1...) and converts it.
* **NWC:** key: {NWC connection URI} — no host required

### Receive-only keys:

The proxy refuses to cache keys that can spend (LND, core-lightning, LNbits, NWC). Use a key that can only create and look up invoices:

* **LND:** use the invoice macaroon, not `admin.macaroon`. It is in the LND data folder under `data/chain/bitcoin/mainnet/invoice.macaroon`. Convert it to hex:
  ```
  xxd -p -c 1000 invoice.macaroon
  ```
  To bake a fresh one with the same permissions:
  ```
  lncli bakemacaroon invoices:read invoices:write address:read address:write onchain:read --save_to=invoice.macaroon
  ```
* **core-lightning:** create a rune that is restricted to the methods Bitrequest uses (run on the node, `commando-rune` on older versions):
  ```
  lightning-cli createrune restrictions='[["method=invoice","method=listinvoices","method=waitinvoice","method=waitanyinvoice","method=getinfo","method=decode","method=decodepay"]]'
  ```
  Use the `rune` value from the output. The built-in `readonly` preset and the admin rune shown in node dashboards are rejected, because they allow more than invoice calls.
* **LNbits:** use the 'Invoice/read key' from the wallet's API info panel, not the 'Admin key'.
* **NWC:** create a connection that only has these permissions: read node info, create invoices, lookup status of invoices and read transaction history. Do not enable any payment permissions.

### Settings:

* **API key:**  Secure your Lightning proxy calls with your personal key. (optional)  
* **successAction:**  Display a personal message in your client's wallet after a successful payment. (optional)  
* **callback:**  Set callback URL to receive status updates. [Documentation and sample templates](https://github.com/bitrequest/webshop-integration/). (optional)  
* **local_tracking:**  Receive callbacks for point-of-sale requests.
* **remote_tracking:** Receive callbacks for shared requests.  
* **logo:** Display your logo on LNURL-enabled Lightning wallets. (512x512px / base64-encoded) 

## Lightning API:

Available endpoints:
* ln-create-invoice
* ln-invoice-status
* ln-request-status
* ln-invoice-decode
* ln-list-invoices

**Endpoint:** {API proxy}/proxy/v1/ln/api/

imp {$implementation} : "lnd" / "core-lightning" / "lnbits" / "spark" / "nwc"

### ln-create-invoice:

POST  

Payload:

```json
{
  "fn": "ln-create-invoice",
  "imp": "{$implementation}",
  "amount": "{$amount}",
  "memo": "{$memo}",
  "id": "{$unique id}", // required for core-lightning label
  "expiry": "{$expiry}", // in seconds
  "x-api": "{$api-key}" // optional
}
```

Response:

```json
{
  "bolt11": "lnbcrt100n1p3r3zvnpp59xxgzarekeh0dg0qa5hu4ap4xlpjl3jd7v4yhx6cqq5668vv8c8qdp8w3jhxapqd9h8vmmfvdjjqctsdyszsnzw24fyc2gcqzpgxqz95sp5cq3lu0kgawn2djhfa7rq34v539t5lnslnyrsdt7zpxqa4z2zx0kq9qyyssqs6akvn2wsx6wjratycg0wmwqhtmgl0cqw4m0xqhj7cgy4uxk6alsln578y8x66utkch7vkav0kz2zc6yx4pygre27h2vtzrat803pqcqj8wzxp",
  "hash": "298c817479b66ef6a1e0ed2fcaf43537c32fc64df32a4b9b580029ad1d8c3e0e",
  "invoice": "$decoded bolt11",
  "proxy": "app.bitrequest.io",
  "request_id": "019c7179-2125-..." // Spark only
}
```

### ln-request-status:

POST  

Payload:

```json
{
  "fn": "ln-request-status",
  "id": "{$payment-id}",
  "x-api": "{$api-key}" // optional
}
```

Response:

```json
{
    "pid": "{$payment-id}",
    "status": "waiting" | "pending" | "paid" | "canceled",
    "rqtype": "local" | "checkout" | "outgoing" | "incoming",
    "proxy": "app.bitrequest.io",
    "version": "0.056"
}
```

### ln-invoice-status:

POST  

Payload:

```json
{
  "fn": "ln-invoice-status",
  "imp": "{$implementation}",
  "hash": "{$payment-hash}",
  "x-api": "{$api-key}" // optional
}
```

Response:

```json
{
    "status": "pending" | "paid" | "canceled",
    "bolt11": "lnbc3u1p3rvxtvpp5ff3a7s2ltau6y23zm3l7xchk95k98wx0ey5l3jyd5ddzz9u97msqhp5a5y3dq8ac8zusau6wwlm927da6cqvxzzqr70rjtvzqf3q2dhwuxscqpjxqyjw5qrzjqftzw4d5r9nsau4nkakrxxdvkm0xgl6yxwuk4lp9yykz5kql0j5vzzkcgvqq8tgqqqqqqqqqqqqqphgq9qsp52kfc2x26ngwp55g0atdv626d2gqaelww6zm7gsv69nnevucy5shq9qy9qsqqeryqqec8gdlfnmvqcs4swwupw0wv2vzhgdzaew9hmgs3z50gfrr3r6lrkfyrxc2gv92sz7cg8hau40s3n5qwdc6a4s2l4fnh7fv2wgqc3zcsn",
    "hash": "4a63df415f5f79a22a22dc7fe362f62d2c53b8cfc929f8c88da35a211785f6e0",
    "amount": "300000",
    "amount_paid": "300000",
    "timestamp": "1647712620000",
    "txtime": "1647712620000",
    "conf": "1",
    "proxy": "app.bitrequest.io",
    "version": "0.056",
    "request_id": "019c7179-2125-...", // Spark only
    "transfer_id": "019c7179-7892-..." // Spark only (sparkscan.io tx link)
}
```

### ln-invoice-decode:

POST  

Payload:

```json
{
  "fn": "ln-invoice-decode",
  "imp": "{$implementation}",
  "hash": "{$payment-hash}",
  "x-api": "{$api-key}" // optional
}
```

Response:

```json
{
    "decoded bolt11 invoice"
}
```

### ln-list-invoices:

POST  

Payload:

```json
{
  "fn": "ln-list-invoices",
  "imp": "{$implementation}",
  "x-api": "{$api-key}" // optional
}
```

Response:

```json
[{bolt11 invoices}]
```
