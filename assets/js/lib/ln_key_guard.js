// Client-side pre-check mirroring proxy/v1/ln/api/ln_key_guard.php: catches an
// LND macaroon or CLN rune that could spend before it ever leaves the browser.
// The proxy re-checks on its side regardless; this only saves a round trip.

const LND_SAFE_OPS = ["invoices:read", "invoices:write", "address:read", "address:write", "onchain:read", "info:read"];
const CLN_SAFE_METHODS = ["invoice", "listinvoices", "waitinvoice", "waitanyinvoice", "getinfo", "decode", "decodepay"];

function g_varint(bytes, pos) {
    let v = 0;
    for (let shift = 0; shift < 28; shift += 7) {
        if (pos.i >= bytes.length) throw new Error("truncated");
        const b = bytes[pos.i++];
        v |= (b & 0x7f) << shift;
        if (b < 128) return v;
    }
    throw new Error("varint");
}

function g_bytes(bytes, pos) {
    const len = g_varint(bytes, pos);
    if (pos.i + len > bytes.length) throw new Error("truncated");
    const out = bytes.slice(pos.i, pos.i + len);
    pos.i += len;
    return out;
}

function g_protobuf(bytes) {
    const fields = [],
        pos = {
            "i": 0
        };
    while (pos.i < bytes.length) {
        const tag = g_varint(bytes, pos);
        if ((tag & 7) !== 2) throw new Error("wire type");
        fields.push([tag >> 3, g_bytes(bytes, pos)]);
    }
    return fields;
}

// Reads one section of a binary v2 macaroon, returns its fields by type
function g_section(bytes, pos) {
    const out = {};
    while (true) {
        const type = g_varint(bytes, pos);
        if (type === 0) return out;
        if (![1, 2, 4].includes(type) || (type in out)) throw new Error("section");
        out[type] = g_bytes(bytes, pos);
    }
}

// Decodes bytes holding an ASCII identifier (entity/action/method names)
function bytes_to_ascii(bytes) {
    return Array.from(bytes).map(b => String.fromCharCode(b)).join("");
}

// Parses a binary v2 LND macaroon (hex) and checks its baked-in ops against LND_SAFE_OPS
function check_lnd_macaroon(hex) {
    if (typeof hex !== "string" || !/^([0-9a-fA-F]{2}){40,1000}$/.test(hex)) return "not a hex macaroon";
    try {
        const bytes = hex_to_bytes(hex);
        if (bytes[0] !== 0x02) return "unknown macaroon version";
        const pos = {
                "i": 1
            },
            head = g_section(bytes, pos);
        while (pos.i < bytes.length && bytes[pos.i] !== 0x00) g_section(bytes, pos); // caveats only narrow
        pos.i++;
        if (g_varint(bytes, pos) !== 6 || g_bytes(bytes, pos).length !== 32 || pos.i !== bytes.length) return "bad signature block";
        const id = head[2] || new Uint8Array(0);
        if (id.length === 0 || id[0] !== 0x03) return "unknown identifier version";
        const ops = [];
        for (const [num, val] of g_protobuf(id.slice(1))) {
            if (num === 1 || num === 2) continue;
            if (num !== 3) return "unknown identifier field";
            let entity = null;
            const actions = [];
            for (const [n, v] of g_protobuf(val)) {
                if (n === 1 && entity === null) entity = bytes_to_ascii(v);
                else if (n === 2) actions.push(bytes_to_ascii(v));
                else return "unknown permission field";
            }
            if (entity === null || !actions.length) return "empty permission";
            for (const a of actions) ops.push(entity + ":" + a);
        }
        if (!ops.length) return "no permissions listed";
        const extra = ops.filter(o => !LND_SAFE_OPS.includes(o));
        return extra.length ? "macaroon grants " + extra.join(", ") : true;
    } catch (e) {
        return "unreadable macaroon";
    }
}

// Checks that every restriction in a CLN rune pins calls to CLN_SAFE_METHODS
function check_cln_rune(rune) {
    if (typeof rune !== "string" || !/^[A-Za-z0-9_-]{43,1000}={0,2}$/.test(rune)) return "not a rune";
    let raw_hex;
    try {
        raw_hex = from_bits(sjcl.codec.base64url.toBits(rune.replace(/=+$/, "")));
    } catch (e) {
        return "not a rune";
    }
    if (!raw_hex || raw_hex.length / 2 < 32) return "not a rune";
    const s = bytes_to_ascii(hex_to_bytes(raw_hex).slice(32)), // restriction text follows the 32-byte authcode
        len = s.length,
        field_re = /[A-Za-z0-9_.\-]*[!=/^$~<>{}#]/y;
    let p = 0;
    while (p < len) {
        let limits = true; // true while every alternative pins the method to a safe one
        let sep = "|";
        while (sep === "|") {
            field_re.lastIndex = p;
            const m = field_re.exec(s);
            if (!m) return "unreadable rune";
            p += m[0].length;
            const field = m[0].slice(0, -1),
                cond = m[0].slice(-1);
            let value = "";
            sep = "";
            while (p < len) {
                let c = s[p++];
                if (c === "|" || c === "&") {
                    sep = c;
                    break;
                }
                if (c === "\\") {
                    if (p >= len) return "unreadable rune";
                    c = s[p++];
                }
                value += c;
            }
            if (sep === "|" && p >= len) return "unreadable rune";
            if (!(field === "method" && cond === "=" && CLN_SAFE_METHODS.includes(value))) limits = false;
        }
        if (limits) return true; // restrictions are ANDed, one tight method list is enough
    }
    return "rune does not restrict methods to receive-only calls";
}