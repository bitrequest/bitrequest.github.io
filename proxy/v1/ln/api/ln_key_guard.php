<?php
// Verifies a cached Lightning credential cannot spend, only receive.
// Returns true when safe, otherwise a string reason to reject caching.

const LND_SAFE_OPS = ["invoices:read", "invoices:write", "address:read", "address:write", "onchain:read", "info:read"];
const CLN_SAFE_METHODS = ["invoice", "listinvoices", "waitinvoice", "waitanyinvoice", "getinfo", "decode", "decodepay"];
const NWC_SAFE_METHODS = ["get_info", "get_budget", "get_balance", "make_invoice", "lookup_invoice", "list_transactions", "make_hold_invoice", "settle_hold_invoice", "cancel_hold_invoice"];

function g_varint($s, &$p) {
	$v = 0;
	for ($shift = 0; $shift < 28; $shift += 7) {
		if ($p >= strlen($s)) throw new Exception("truncated");
		$b = ord($s[$p++]);
		$v |= ($b & 0x7f) << $shift;
		if ($b < 128) return $v;
	}
	throw new Exception("varint");
}

function g_bytes($s, &$p) {
	$len = g_varint($s, $p);
	if ($p + $len > strlen($s)) throw new Exception("truncated");
	$out = substr($s, $p, $len);
	$p += $len;
	return $out;
}

function g_protobuf($s) {
	$fields = [];
	for ($p = 0; $p < strlen($s);) {
		$tag = g_varint($s, $p);
		if (($tag & 7) !== 2) throw new Exception("wire type");
		$fields[] = [$tag >> 3, g_bytes($s, $p)];
	}
	return $fields;
}

// Reads one section of a binary v2 macaroon, returns its fields by type
function g_section($s, &$p) {
	$out = [];
	while (true) {
		$type = g_varint($s, $p);
		if ($type === 0) return $out;
		if (!in_array($type, [1, 2, 4], true) || isset($out[$type])) throw new Exception("section");
		$out[$type] = g_bytes($s, $p);
	}
}

// Parses a binary v2 LND macaroon and checks its baked-in ops against LND_SAFE_OPS
function check_lnd_macaroon($hex) {
	if (!is_string($hex) || !preg_match('/^([0-9a-fA-F]{2}){40,1000}$/', $hex)) return "not a hex macaroon";
	try {
		$s = hex2bin($hex);
		if ($s[0] !== "\x02") return "unknown macaroon version";
		$p = 1;
		$head = g_section($s, $p);
		while ($p < strlen($s) && $s[$p] !== "\x00") g_section($s, $p); // caveats only narrow
		$p++;
		if (g_varint($s, $p) !== 6 || strlen(g_bytes($s, $p)) !== 32 || $p !== strlen($s)) return "bad signature block";
		$id = $head[2] ?? "";
		if ($id === "" || $id[0] !== "\x03") return "unknown identifier version";
		$ops = [];
		foreach (g_protobuf(substr($id, 1)) as [$num, $val]) {
			if ($num === 1 || $num === 2) continue;
			if ($num !== 3) return "unknown identifier field";
			$entity = null;
			$actions = [];
			foreach (g_protobuf($val) as [$n, $v]) {
				if ($n === 1 && $entity === null) $entity = $v;
				elseif ($n === 2) $actions[] = $v;
				else return "unknown permission field";
			}
			if ($entity === null || !$actions) return "empty permission";
			foreach ($actions as $a) $ops[] = $entity . ":" . $a;
		}
		if (!$ops) return "no permissions listed";
		$extra = array_diff($ops, LND_SAFE_OPS);
		return $extra ? "macaroon grants " . implode(", ", $extra) : true;
	} catch (Exception $e) {
		return "unreadable macaroon";
	}
}

// Checks that every restriction in a CLN rune pins calls to CLN_SAFE_METHODS
function check_cln_rune($rune) {
	if (!is_string($rune) || !preg_match('/^[A-Za-z0-9_-]{43,1000}={0,2}$/', $rune)) return "not a rune";
	$raw = base64_decode(strtr($rune, "-_", "+/"));
	if ($raw === false || strlen($raw) < 32) return "not a rune";
	$s = substr($raw, 32);
	$len = strlen($s);
	$p = 0;
	while ($p < $len) {
		$limits = true; // true while every alternative pins the method to a safe one
		$sep = "|";
		while ($sep === "|") {
			if (!preg_match('/\G((?:[^[:punct:]]|[_.\-])*)([!=\/^$~<>{}#])/', $s, $m, 0, $p)) return "unreadable rune";
			$p += strlen($m[0]);
			$value = "";
			$sep = "";
			while ($p < $len) {
				$c = $s[$p++];
				if ($c === "|" || $c === "&") { $sep = $c; break; }
				if ($c === "\\") {
					if ($p >= $len) return "unreadable rune";
					$c = $s[$p++];
				}
				$value .= $c;
			}
			if ($sep === "|" && $p >= $len) return "unreadable rune";
			if (!($m[1] === "method" && $m[2] === "=" && in_array($value, CLN_SAFE_METHODS, true))) $limits = false;
		}
		if ($limits) return true; // restrictions are ANDed, one tight method list is enough
	}
	return "rune does not restrict methods to receive-only calls";
}

// Checks an NWC connection's own reported permitted methods against NWC_SAFE_METHODS
function check_nwc_methods($methods) {
	if (!is_array($methods) || !$methods) return "wallet did not report permissions";
	$extra = array_diff($methods, NWC_SAFE_METHODS);
	return $extra ? "connection allows " . implode(", ", $extra) : true;
}

// $call($method, $path, $body) returns the decoded JSON response of the LNbits instance
function check_lnbits_key($call) {
	$wallet = $call("GET", "/api/v1/wallet", null);
	if (!is_array($wallet) || !isset($wallet["balance"])) return "unable to verify key";
	$pay = $call("POST", "/api/v1/payments", ["out" => true]); // no invoice attached, nothing can be paid
	$denied = $pay["detail"] ?? ($pay["error"]["message"] ?? "");
	if (!is_string($denied) || strpos($denied, "Invoice (or Admin) key required.") === false) return "unable to prove the key cannot pay";
	return true;
}

// Dispatches to the right receive-only check for the credential's implementation.
function check_ln_credential($imp, $key, $host) {
	if ($imp === "spark") return preg_match('/^0[23][0-9a-f]{64}$/i', (string) $key) ? true : "outdated Spark setup, please remove this node and add it again with your Spark address";
	if ($imp === "lnd") return check_lnd_macaroon($key);
	if ($imp === "core-lightning") return check_cln_rune($key);
	if ($imp === "nwc") {
		include_once __DIR__ . "/nwc/nwc.php";
		try {
			$info = nwc_get_info($key);
		} catch (Exception $e) {
			return "unable to verify key";
		}
		return check_nwc_methods($info["methods"] ?? null);
	}
	if ($imp === "lnbits") {
		if (!$host) return "missing host";
		$call = function ($method, $path, $body) use ($host, $key) {
			$headers = ["tls_wildcard" => true, "Content-Type: application/json", "X-Api-Key: " . $key];
			$resp = curl_get($host . $path, $method === "POST" ? json_encode($body) : null, $headers);
			return json_decode($resp, true);
		};
		return check_lnbits_key($call);
	}
	return "unsupported implementation";
}
