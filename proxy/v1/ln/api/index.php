<?php
header("Content-Type: application/json");
header("Access-Control-Allow-Headers: Cache-Control, Pragma");
header("Access-Control-Allow-Origin: *");
ignore_user_abort(true); // keep running if client disconnects mid-request

include_once "../../filter.php";
include_once "../../../config.php";
include_once "../../api.php";
include_once "ln_key_guard.php";

$pdat = $_POST;
if (isset($pdat["ping"])) {
	echo r_objl2("pong");
	return;
}
$gdat = $_GET;

// Server and request information
$request_uri = $_SERVER["REQUEST_URI"];
$path = strpos($request_uri, "v1/ln") !== false ? explode("v1/ln", $request_uri)[0] : $request_uri;
$server_host = $_SERVER["HTTP_HOST"];
$server_path = $server_host . $path;

// Setup and API key handling
$setup = $lightning_setup;
$api_key = $setup["apikey"];
$key_hash = substr(hash("sha256", $api_key), 0, 10);
$provided_api_key = is_string($pdat["x-api"] ?? null) ? $pdat["x-api"] : false;
$post_api_key = (is_string($provided_api_key) && strlen($provided_api_key) == 10) ? $provided_api_key : substr(hash("sha256", (string) $provided_api_key), 0, 10);

// Error messages
$key_error = "API key required for " . $server_path;
$wrong_key = "Wrong API key for lightning Proxy";

// GET and POST data handling
$imp = $gdat["i"] ?? $pdat["imp"] ?? false;
$requested_amount = $gdat["a"] ?? false;
$specified_amount = $gdat["amount"] ?? false;
$title = $gdat["m"] ?? false;
$get_id = $gdat["id"] ?? false;

// ID parsing
$type = $get_id ? substr($get_id, 0, 1) : false;
$type_text = "unknown";
switch ($type) {
	case "1":
		$type_text = "local";
		break;
	case "2":
		$type_text = "outgoing";
		break;
	case "3":
		$type_text = "checkout";
		break;
}
$get_pid = $get_id ? safe_filename(substr($get_id, 1, 10)) : false;
$get_nid = ($get_id && strlen($get_id) > 15) ? substr($get_id, 11) : false;

// POST data
$post_pid = safe_filename($pdat["id"] ?? false);
$post_nid = $pdat["nid"] ?? false;
$p_expiry = $imp === "spark" ? 3000 : ($pdat["expiry"] ?? 60);

// Lightning GET request validation
$lnget = $imp && $get_pid && $requested_amount > -1 && $specified_amount;

// Configuration
$callback_url = $setup["callback_url"] ?? "";
$local_tracking = $setup["local_tracking"] === "yes" ? "yes" : "no";
$remote_tracking = $setup["remote_tracking"] === "yes" ? "yes" : "no";
$fn = $pdat["fn"] ?? false;

// Check if API key is required and validate it
if ($api_key && !($lnget && !$pdat)) {
	if ($provided_api_key === "false") {
		echo json_encode(r_err($key_error, 1));
		return;
	}
	if (!hash_equals($post_api_key, $key_hash)) {
		echo json_encode(r_err($wrong_key, 2));
		return;
	}
}

// Handle "add" operation
if (isset($pdat["add"])) {
	$result = api(null, json_encode($pdat), null, 0, "tx", null, null);
	// Add TOR support info
	$result["tor"] = has_tor();
	echo json_encode(["ping" => $result]);
	return;
}

// Handle "pingpw" operation (likely a ping/pong check)
if (isset($pdat["pingpw"])) {
	echo r_objl2("pong");
	return;
}

// Handle "put" operation
if ($fn === "put") {
	$pl = $pdat["pl"] ?? false;
	$rqtype = $pdat["rqtype"] ?? false;
	$status = safe_filename($pl["status"] ?? false);
	$cred_resp = false;
	$cred_error = null;
	$stat_resp = false;
	$stat_content = [
		"pid" => $status,
		"rqtype" => $rqtype,
		"proxy" => $server_host,
		"status" => "waiting",
		"version" => VERSION
	];
	if ($pl) {
		// Process credentials if available
		$creds = $pl["cred"] ?? false;
		if ($creds) {
			$contents = json_decode(base64_decode($creds), true);
			$cred_file = is_array($contents) ? safe_filename($contents["file"] ?? false) : false;
			$cred_key = is_array($contents) ? ($contents["key"] ?? null) : null;
			$cred_imp = is_array($contents) ? ($contents["imp"] ?? null) : null;
			// Bind the file to the key: the nid must be sha256(key)[0:10], same as the client's sha_sub
			if ($cred_file && is_string($cred_key) && $cred_key !== "" && hash_equals(substr(hash("sha256", $cred_key), 0, 10), $cred_file)) {
				// Reject caching a key that could spend rather than only receive
				$guard = check_ln_credential($cred_imp, $cred_key, $contents["host"] ?? null);
				if ($guard !== true) {
					$cred_error = $guard;
				} else {
					$cred_path = "cache/1w/" . $cred_file;
					$existing = file_exists($cred_path) ? json_decode(base64_decode(file_get_contents($cred_path)), true) : null;
					$is_live = is_array($existing) && is_cache_valid($cred_path, 604800);
					// Write when the slot is free/expired, or rewrite (refreshes mtime + host) for the same key
					if (!$is_live || hash_equals((string) ($existing["key"] ?? ""), $cred_key)) {
						api(null, $creds, null, 0, "1w", null, $cred_file);
						$cred_resp = true;
					}
				}
			}
		}
		
		// Process status information
		if ($status) {
			$statfile = "cache/tx/" . $status;
			$prev = file_exists($statfile) ? json_decode((string) file_get_contents($statfile), true) : null;
			$stat_content["nid"] = (is_array($prev) && array_key_exists("nid", $prev)) ? $prev["nid"] : ($cred_resp ? $cred_file : null);
			$prev_payable = is_array($prev) && !empty($prev["bolt11"]) && (int) ($prev["timestamp"] ?? 0) + (int) ($prev["expiry"] ?? 60) * 1000 > time() * 1000;
			if ($prev_payable) {
				// Keep an invoice that can still be paid, a re-put must not orphan it
				$stat_content = $prev;
				$stat_resp = true;
			} elseif (file_exists($statfile) && $rqtype === "local") {
				// Update existing status file for local request
				$get_content = file_get_contents($statfile);
				if ($get_content) {
					$stat_obj = json_decode($get_content, true);
					$stat_obj["status"] = "waiting";
					$stat_obj["nid"] = $stat_content["nid"];
					$stat_content = $stat_obj;
					file_put_contents($statfile, json_encode($stat_content));
				}
				$stat_resp = true;
			} else {
				// Create new status entry via API
				$put_result = api(null, json_encode($stat_content), null, 0, "tx", null, $status);
				$p_result = $put_result["br_result"] ?? false;
				if ($p_result) {
					$stat_content = [
						"pid" => $status,
						"rqtype" => $rqtype,
						"proxy" => $server_host,
						"status" => "waiting",
						"version" => VERSION
					];
					$stat_resp = true;
				}
			}
		}
	}
	$response = json_encode([
		"creds" => $cred_resp,
		"cred_error" => $cred_error,
		"stat" => $stat_resp,
		"content" => $stat_content,
		"version" => VERSION
	]);
	echo $response;
	return;
}

// Handle "ln-request-status" operation
if ($fn === "ln-request-status" && $post_pid) {
	$filename = "cache/tx/" . $post_pid;
	if (file_exists($filename)) {
		$get_content = file_get_contents($filename);
		if ($get_content !== false) {
			echo $get_content;
			return;
		}
	}
	echo json_encode(["status" => "not found"]);
	return;
}

// Check if the implementation is supported
if (in_array($imp, ["lnd", "lnbits", "core-lightning", "nwc", "spark"])) {
	$allowed_functions = ["ln-create-invoice", "ln-list-invoices", "ln-invoice-status", "ln-invoice-decode"];
	if ($lnget || in_array($fn, $allowed_functions)) {
		
		// Include Spark SDK if needed
		if ($imp === "spark") {
			include_once "spark/spark.php";
		}
		
		// Include NWC SDK if needed
		if ($imp === "nwc") {
			include_once "nwc/nwc.php";
		}
		
		// Initialize variables for host, key, and other settings
		$host = $key = $cached = false;
		$type = "lnurl";
		$isproxy = false;
		$nid = safe_filename($get_nid ? $get_nid : ($post_nid ? $post_nid : false));

		// Check for cached credentials
		if ($nid) {
			$filename = "cache/1w/" . $nid;
			if (file_exists($filename)) {
				
				// Attempt to read and decode cached credentials
				$get_content = file_get_contents($filename);
				if ($get_content && ($contents = json_decode(base64_decode($get_content), true))) {
					$cached = $contents;
					
					// Use cached host and key if available
					if (!empty($contents["host"])) {
						$host = $contents["host"];
						$type = "cache";
						$isproxy = false;
					}
					if (!empty($contents["key"])) {
						$key = $contents["key"];
					}
				}
			}
		}

		// Prioritize server credentials over cached ones
		$cred = $setup[$imp];
		if (!empty($cred["host"])) {
			$host = $cred["host"];
			$type = "lnurl";
			$isproxy = true;
		}
		if (!empty($cred["key"])) {
			$key = $cred["key"];
		}

		// Prioritize POST data over server and cached credentials
		$posthost = $pdat["host"] ?? false;
		$postkey = $pdat["key"] ?? false;
		if ($posthost) {
			$host = $posthost;
			$type = "post";
			$isproxy = false;
		}
		if ($postkey) {
			$key = $postkey;
			$isproxy = false;
		}
		
		// Spark and NWC use built-in endpoints; ensure host is set for validation
		if (!$host) {
			if ($imp === "spark") {
				$host = "https://api.lightspark.com";
			}
			if ($imp === "nwc") {
				$host = "Nostr Wallet Connect";
			}
		}

		if (in_array($imp, ["lnd", "core-lightning", "lnbits"]) && !empty($cred["key"]) && $key === $cred["key"] && $host !== ($cred["host"] ?? "")) {
			$key = false;
		}
		if ($posthost && !$postkey && !empty($cached["key"]) && $key === $cached["key"] && $posthost !== ($cached["host"] ?? "")) {
			$key = false;
		}

		if (!$postkey) {
			unset($_POST["tor_proxy"]);
		}

		$GLOBALS["trusted_host"] = ($host && $host === ($cred["host"] ?? "")) ? $host : "";

		// Tracking-bound calls may only use the node that was bound to this payment id at put time
		$rq_pid = $lnget ? $get_pid : $post_pid;
		$track = ($rq_pid && is_file("cache/tx/" . $rq_pid)) ? json_decode((string) file_get_contents("cache/tx/" . $rq_pid), true) : null;
		$uses_track = $lnget || $fn === "ln-invoice-status" || ($fn === "ln-invoice-decode" && $type === "cache") || ($fn === "ln-create-invoice" && !empty($pdat["b11"]));
		if ($uses_track && ($type === "post" || ($cached && !hash_equals((string) ($track["nid"] ?? ""), (string) $nid)))) {
			$e_msg = "node does not match this payment id";
			echo json_encode($lnget ? ["status" => "ERROR", "reason" => $e_msg] : r_err($e_msg, null));
			return;
		}
		// Check if host and key are available, return error if not
		if (!$host || !$key) {
			$cname = !$key ? "keys" : "hostname";
			$_mdef = "Please enter your " . $cname;
			$e_msg = $type === "lnurl" ? $_mdef . " in " . $server_path . "config.php" : 
					 ($type === "post" ? $_mdef : "missing " . $cname);
			
			echo json_encode($lnget ? 
				["status" => "ERROR", "reason" => $e_msg] : 
				r_err($e_msg, null)
			);
			return;
		}

		// Handle different Lightning Network functions
		$pingtest = $pdat["pingtest"] ?? false;

		if ($fn === "ln-create-invoice") {
			if ($type === "cache" && empty($pdat["b11"])) {
				echo json_encode(r_err("invoice creation needs a payment id", null));
				return;
			}
			if ($pingtest && $type === "post") {
				$guard = check_ln_credential($imp, $key, $host);
				if ($guard !== true) {
					echo json_encode(r_err("This key can spend, not just receive: " . $guard, null));
					return;
				}
			}
			$amount = $pdat["amount"];
			$lnurl_id = $type === "lnurl" ? " (LNURL)" : "";
			$memo = ($pdat["memo"] ?? "") . $lnurl_id;
			$invoice = create_invoice($imp, $post_pid, $host, $key, $amount, $memo, $type, $pingtest, null, $p_expiry);
			
			if ($invoice) {
				// Store invoice tracking data if bolt11 is requested
				if ($post_pid && !empty($pdat["b11"]) && !empty($invoice["bolt11"])) {
					$path = "cache/tx/" . $post_pid;
					if (file_exists($path)) {
						$s_content = [
							"pid" => $post_pid,
							"rqtype" => "outgoing",
							"proxy" => $server_host,
							"boltcard" => isset($_POST["boltcard"]),
							"status" => "pending",
							"bolt11" => $invoice["bolt11"],
							"hash" => $invoice["hash"],
							"amount" => (int)$amount,
							"amount_paid" => null,
							"timestamp" => time() * 1000,
							"txtime" => null,
							"conf" => 0,
							"nid" => $track["nid"] ?? null,
							"expiry" => (int) $p_expiry
						];
						if (isset($invoice["request_id"])) {
							$s_content["request_id"] = $invoice["request_id"];
						}
						file_put_contents($path, json_encode($s_content));
					}
				}
				echo json_encode(strip_preimage($invoice));

				// Spark: run preimage ceremony after response
				if ($imp === "spark" && isset($invoice["preimage"])) {
					spark_flush_response();
					spark_store_preimage_shares($key, $invoice["preimage"], $invoice["bolt11"], $invoice["hash"]);
				}
			}
			return;
		}

		if ($fn === "ln-list-invoices") {
			$invoices = list_invoices($imp, $host, $key, $type, $pingtest || $type === "cache");
			echo json_encode($invoices);
			return;
		}

		if ($fn === "ln-invoice-status" || $fn === "ln-invoice-decode") {
			$hash = $pdat["hash"] ?? false;
			if (($fn === "ln-invoice-status" || $type === "cache") && (!$hash || !hash_equals((string) ($track["request_id"] ?? $track["hash"] ?? ""), (string) $hash))) {
				echo json_encode(r_err("invoice does not belong to this payment id", null));
				return;
			}
			$itype = $pdat["type"] ?? false;
			$ttype = ($itype === "incoming") ? "outgoing" : $itype;
			$lndecode = invoice_lookup($imp, $post_pid, $host, $key, $hash, $ttype, $track["expiry"] ?? $p_expiry, $fn === "ln-invoice-status");
			echo json_encode($lndecode);
			
			// Process callbacks for paid or canceled invoices
			if ($fn === "ln-invoice-status" && $callback_url && strlen($callback_url) > 10) {
				$callback = ($pdat["callback"] ?? "") === "yes" ? "yes" : "no";
				if ($callback === "yes" && $ttype) {
					$inv_status = $lndecode["status"];
					if (($inv_status === "paid" || $inv_status === "canceled") && ($track["cb"] ?? null) !== $inv_status) {
						$track["cb"] = $inv_status;
						file_put_contents("cache/tx/" . $post_pid, json_encode($track));
						handle_callback($callback_url, $lndecode, $ttype, $remote_tracking, $local_tracking);
					}
				}
			}
			return;
		}

		// Handle LNURL-pay flow
		if ($lnget) {
			// Validate amount meets minimum requirements
			if ($specified_amount < $requested_amount) {
				echo json_encode([
					"status" => "ERROR",
					"reason" => "Amount must be at least " . $requested_amount / 1000 . " satoshis, got " . $specified_amount / 1000 . "."
				]);
				return;
			}
			
			$path = "cache/tx/" . $get_pid;
			$successmessage = $setup["successAction"] ?? false;
			$routes = $cred["routes"] ?? [];
			
			if (file_exists($path)) {
				$g_content = file_get_contents($path);
				if ($g_content) {
					// Check for existing valid invoice
					$g_dec = json_decode($g_content, true);
					$timestamp = $g_dec["timestamp"] ?? false;
					$reuse_ms = (int) ($g_dec["expiry"] ?? 60) * 1000 - 20000;
					if ($timestamp && (time() * 1000 - $timestamp) < $reuse_ms && (int) ($g_dec["amount"] ?? 0) === (int) $specified_amount) {
						$saved_inv = $g_dec["bolt11"] ?? false;
						if ($saved_inv) {
							echo json_encode(["pr" => $saved_inv, "routes" => $routes]);
							return;
						}
					}
				}
				
				// Prepare invoice metadata
				$memo = $title ?? null;
				$logo = $setup["logo"];
				$meta_arr = [["text/plain", $memo]];
				if (strlen($logo) > 200) {
					$meta_arr[] = ["image/png;base64", $logo];
				}
				$desc_hash = d_hash($meta_arr);
				
				// Create a new invoice
				if ($lnget) {
					// Notify payment server about spark/nwc invoice generation, this might take up to 5 seconds.
					if ($imp === "nwc" || $imp === "spark") {
						$status = json_encode([
							"pid" => $get_pid,
							"status" => "generate",
							"rqtype" => $type_text
						]);
						$postheaders = ["post: " . $status];
						curl_get(LIGHTNING_WS_CALLBACK . "/", $status, $postheaders);
					}
				}
				$result = create_invoice($imp, $get_pid, $host, $key, $specified_amount, $memo, $type, null, $desc_hash, $p_expiry);
				if ($result) {
					$inv_error = $result["error"] ?? false;
					if ($inv_error) {
						echo json_encode(["status" => "ERROR", "reason" => $inv_error]);
						return;
					}
					
					$pr = $result["bolt11"];
					$hash = $result["hash"];
					
					if ($pr && $hash) {
						if ($imp === "spark" && isset($result["preimage"])) {
							set_time_limit(120);
							$ceremony_result = spark_store_preimage_shares($key, $result["preimage"], $pr, $hash);
							if ($ceremony_result !== true) {
								echo json_encode(["status" => "ERROR", "reason" => "Preimage ceremony failed: " . $ceremony_result]);
								return;
							}
						}

						// Return invoice to wallet — preimage shares already with operators
						$inv_arr = ["pr" => $pr, "routes" => $routes];
						if ($successmessage && strlen($successmessage) > 2) {
							$inv_arr["successAction"] = ["tag" => "message", "message" => $successmessage];
						}
						echo json_encode($inv_arr);

						// Store invoice details for tracking
						$s_content = [
							"pid" => $get_pid,
							"rqtype" => $type_text,
							"proxy" => $server_host,
							"status" => "pending",
							"bolt11" => $pr,
							"hash" => $hash,
							"amount" => (int)$specified_amount,
							"amount_paid" => null,
							"timestamp" => time() * 1000,
							"txtime" => null,
							"conf" => 0,
							"nid" => $track["nid"] ?? null,
							"expiry" => (int) $p_expiry
						];
						if (isset($result["request_id"])) {
							$s_content["request_id"] = $result["request_id"];
						}

						$tx_content = json_encode($s_content);
						file_put_contents($path, $tx_content);

						if ($imp === "spark") {
							spark_flush_response();
						}

						$postheaders = ["post: " . $tx_content];
						curl_get(LIGHTNING_WS_CALLBACK . "/", $tx_content, $postheaders);

						// Trigger callback if configured
						if ($callback_url && strlen($callback_url) > 10) {
							handle_callback($callback_url, $s_content, $type_text, $remote_tracking, $local_tracking);
						}
					} else {
						echo json_encode(["status" => "ERROR", "reason" => "failed to create invoice"]);
					}
				} else {
					echo json_encode(["status" => "ERROR", "reason" => "failed to create invoice"]);
				}
			} else {
				echo json_encode(["status" => "ERROR", "reason" => "Tracking file " . ($get_pid ?: "unknown") . " not found. Please chmod proxy/v1/ln/api to 777"]);
			}
		}
		return;
	}
	echo json_encode(["status" => "ERROR", "reason" => "forbidden"]);
	return;
} else {
	$imp_error = "implementation '" . $imp . "' not supported";
	echo json_encode($lnget ? 
		["status" => "ERROR", "reason" => $imp_error] : 
		r_err($imp_error, null)
	);
	return;
}

	// Process and send callback notifications based on transaction type and tracking settings
	function handle_callback($callback_url, $content, $type, $remote_tracking, $local_tracking) {
		if ($remote_tracking === "yes" && $local_tracking === "yes") {
			curl_get($callback_url, $content, null); // track all
		} elseif ($remote_tracking === "yes" && $local_tracking !== "yes") {
			if (in_array($type, ["outgoing", "checkout"])) {
				curl_get($callback_url, $content, null); // track outgoing and checkout
			}
		} elseif ($remote_tracking !== "yes" && $local_tracking === "yes") {
			if (in_array($type, ["local", "checkout"])) {
				curl_get($callback_url, $content, null); // track local and checkout
			}
		} elseif ($type === "checkout") {
			curl_get($callback_url, $content, null); // only track checkout
		}
	}
	
	// Create a new Lightning Network invoice based on implementation type and parameters
	function create_invoice($imp, $pid, $host, $key, $amount, $memo, $type, $pingtest, $desc_hash, $expiry) {
		if ($imp === "lnd") {
			// LND implementation
			$rpcurl = $host . "/v1/invoices";
			$pl = [];
			if ($memo) {
				$pl["memo"] = $memo;
			}
			if ((int)$amount > 0) {
				$pl["value_msat"] = (int)$amount;
			}
			$pl["expiry"] = $expiry;
			$data = json_encode($pl);
			$headers = [
				"tls_wildcard" => true,
				"Grpc-Metadata-macaroon: " . $key
			];
			$inv = curl_get($rpcurl, $data, $headers);
			if ($inv) {
				return invoice_uniform($imp, $inv, $type);
			}
		}
		
		if ($imp === "core-lightning") {
			$rpcurl = $host . "/v1/invoice";
			$pl = [];
			$pl["label"] = $pid;
			if ($memo) {
				$pl["description"] = $memo;
			}
			if ($amount) {
				$pl["amount_msat"] = $amount;
			}
			$pl["expiry"] = $expiry;
			$payload = json_encode($pl);
			$headers = [
				"tls_wildcard" => true
			];
			$headers[] = "Content-Type: application/json";
			$headers[] = "Rune: " . $key;
			$inv = curl_get($rpcurl, $payload, $headers);
			if ($inv) {
				$result = invoice_uniform($imp, $inv, $type);
				return $result;
			}
		}
	
		if ($imp === "lnbits") {
			// LNbits implementation
			$rpcurl = $host . "/api/v1/payments";
			$pl = ["out" => false, "expiry" => (int) $expiry];
			if ($memo) {
				$pl["memo"] = $memo;
			}
			if ($amount) {
				$pl["amount"] = intdiv((int) $amount, 1000);
			}
			$data = json_encode($pl);
			$headers = [
				"tls_wildcard" => true,
				"Content-Type: application/json",
				"X-Api-Key: " . $key
			];
			$inv = curl_get($rpcurl, $data, $headers);
			if ($inv) {
				return invoice_uniform($imp, $inv, $type);
			}
		}
		
		if ($imp === "nwc") {
			if ($pingtest) {
				$getinfo = nwc_get_info($key);
				if ($getinfo) {
					$info = json_encode($getinfo);
					return invoice_uniform($imp, $info, $type);
				}
			}
			$result = nwc_create_invoice($key, (int)$amount, $memo, (int)$expiry);
			if (isset($result["error"])) {
				return r_err("NWC: " . $result["error"], null);
			}
			$inv = json_encode($result);
			return invoice_uniform($imp, $inv, $type);
		}

		if ($imp === "spark") {
			$result = spark_create_invoice($key, (int)$amount, $memo, $desc_hash, 3000);
			if (isset($result["error"])) {
				return r_err("spark: " . $result["error"], null);
			}
			$inv = json_encode($result);
			return invoice_uniform($imp, $inv, $type);
		}
	
		return r_err("unable to create invoice", null);
	}
	
	// Standardize invoice data format across different Lightning Network implementations
	function invoice_uniform($imp, $inv, $type) {
		if (!$inv) {
			return false;
		}
	
		$proxy_host = $_SERVER["HTTP_HOST"];
		$dat = json_decode($inv, true);
		if (json_last_error() !== JSON_ERROR_NONE) {
			return false;
		}
		
		// Extract any error messages from the response
		$error = isset($dat["error"]) ? $imp . ": " . (is_array($dat["error"]) ? $dat["error"]["code"] . ": " . $dat["error"]["message"] : $dat["error"]) : null;
	
		$result = [
			"invoice" => $dat,
			"proxy" => $proxy_host,
			"type" => $type,
			"error" => $error,
			"tor" => has_tor()
		];
	
		// Format specific fields based on implementation
		if ($imp === "lnd") {
			return array_merge($result, [
				"bolt11" => $dat["payment_request"],
				"hash" => lnd_b64_dec($dat["r_hash"])
			]);
		}
		
		if ($imp === "core-lightning") {
			return array_merge($result, [
				"bolt11" => $dat["bolt11"],
				"hash" => $dat["payment_hash"]
			]);
		}
	
		if ($imp === "lnbits") {
			$bolt11 = isset($dat["bolt11"]) ? $dat["bolt11"] : $dat["payment_request"];
			return array_merge($result, [
				"bolt11" => $bolt11,
				"hash" => $dat["payment_hash"]
			]);
		}
		
		if ($imp === "nwc") {
			return array_merge($result, [
				"bolt11" => $dat["invoice"],
				"hash" => $dat["payment_hash"]
			]);
		}

		if ($imp === "spark") {
			return array_merge($result, [
				"bolt11" => $dat["bolt11"],
				"hash" => $dat["hash"],
				"preimage" => $dat["preimage"] ?? null,
				"request_id" => $dat["request_id"] ?? null
			]);
		}
	
		return false;
	}
	
	// Retrieve a list of invoices from the Lightning Network node based on implementation
	function list_invoices($imp, $host, $key, $type, $pingtest) {
		$headers = [
			"tls_wildcard" => true,
			"Content-Type: application/json"
		];
	
		// Modify the list_invoices function for LND
		if ($imp === "lnd") {
			$rpcurl = $host . "/v1/invoices?reversed=true";
			$headers[] = "Grpc-Metadata-macaroon: " . $key;
			$invoices = curl_get($rpcurl, null, $headers);
			$result = json_decode($invoices, true);
			
			// Check if we got an array of invoices or a single invoice
			if (isset($result["invoices"]) && is_array($result["invoices"])) {
				$connected = true;
			} else if (isset($result["r_hash"])) {
				// We received a single invoice - wrap it in the expected structure
				$result = ["invoices" => [$result]];
				$connected = true;
			} else {
				$connected = false;
			} 
			return process_invoice_result($result, $connected, $type, $pingtest);
		}
		
		if ($imp === "core-lightning") {
			$rpcurl = $host . "/v1/listinvoices";
			$headers = [
				"tls_wildcard" => true
			];
			$headers[] = "Content-Type: application/json";
			$headers[] = "Rune: " . $key;
			$invoices = curl_get($rpcurl, "{}", $headers);
			$result = json_decode($invoices, true);
			
			// Check if we got an array of invoices or a single invoice
			if (isset($result["invoices"]) && is_array($result["invoices"])) {
				$connected = true;
			} else if (isset($result["payment_hash"])) {
				// We received a single invoice - wrap it in the expected structure
				$result = ["invoices" => [$result]];
				$connected = true;
			} else {
				$connected = false;
			} 
			return process_invoice_result($result, $connected, $type, $pingtest);
		}
	
		if ($imp === "lnbits") {
			// LNbits implementation
			$rpcurl = $host . "/api/v1/wallet";
			$headers[] = "X-Api-Key: " . $key;
			$invoices = curl_get($rpcurl, null, $headers);
			$result = json_decode($invoices, true);
			$connected = ($result["balance"] > -1);
			return process_invoice_result($result, $connected, $type, $pingtest);
		}
		
		if ($imp === "nwc") {
			try {
				$result = nwc_list_transactions($key, 50);
				if (isset($result["invoices"]) && is_array($result["invoices"])) {
					$connected = true;
				} else {
					$connected = false;
				}
			} catch (Exception $e) {
				// list_transactions not supported — fall back to get_info
				try {
					$info = nwc_get_info($key);
					$connected = isset($info["alias"]) || isset($info["methods"]);
					$result = $connected ? ["nwc" => "connected"] : ["error" => "get_info failed"];
				} catch (Exception $e2) {
					$connected = false;
					$result = ["error" => $e2->getMessage()];
				}
			}
			return process_invoice_result($result, $connected, $type, $pingtest);
		}

		if ($imp === "spark") {
			// Spark - test connection by authenticating
			$auth = spark_receiver_pubkey($key) ? spark_authenticate(spark_server_key()) : ["error" => "invalid identity public key"];
			$connected = !isset($auth["error"]);
			$result = $connected ? ["spark" => "connected"] : ["error" => $auth["error"]];
			return process_invoice_result($result, $connected, $type, $pingtest);
		}
		return false;
	}
	
	function strip_preimage($value) {
		if (!is_array($value)) {
			return $value;
		}
		unset($value["r_preimage"], $value["payment_preimage"], $value["preimage"]);
		return array_map("strip_preimage", $value);
	}
	
	// Process and standardize invoice list results with connection status information
	function process_invoice_result($result, $connected, $type, $pingtest) {
		$m_dat = [
			"connected" => $connected,
			"type" => $type
		];
	
		// For ping tests, only return connection status
		if ($pingtest && $connected) {
			return ["mdat" => $m_dat];
		}
		
		$result = strip_preimage($result);
		// Add metadata to full result
		$result["mdat"] = $m_dat;
		return $result;
	}
	
	// Look up details of a specific invoice by hash or id based on implementation
	function invoice_lookup($imp, $pid, $host, $key, $hash, $type, $expiry, $status) {
		$headers = [
			"tls_wildcard" => true,
			"Content-Type: application/json"
		];
		if ($imp === "lnd") {
			// Handle different hash formats
			$lnd_hash = (substr($hash, -1) == "=") ? lnd_b64_dec($hash) : $hash;
			if (!preg_match("/^[a-f0-9]{64}$/i", (string) $lnd_hash)) {
				return r_err("invalid hash", null);
			}
			$rpcurl = $host . "/v1/invoice/" . $lnd_hash;
			$headers[] = "Grpc-Metadata-macaroon: " . $key;
			
			$inv = curl_get($rpcurl, null, $headers);
			$result = json_decode($inv, true);
			
			// Check for valid response with r_hash
			$is_valid = is_array($result) && isset($result["r_hash"]);
			return process_invoice_lookup($imp, $result, $is_valid, $pid, $type, $expiry, $status);
		}
		
		if ($imp === "core-lightning") {
			$rpcurl = $host . "/v1/listinvoices";
			$headers = [
				"tls_wildcard" => true
			];
			$headers[] = "Content-Type: application/json";
			$headers[] = "Rune: " . $key;
			$data = json_encode(["payment_hash" => $hash]);
			$inv = curl_get($rpcurl, $data, $headers);
			$result = json_decode($inv, true);
			
			// Check for valid response with r_hash
			$invoice = isset($result["invoices"][0]) ? $result["invoices"][0] : null;
			$is_valid = is_array($invoice) && isset($invoice["payment_hash"]);
			return process_invoice_lookup($imp, $invoice, $is_valid, $pid, $type, $expiry, $status);
		}
	
		if ($imp === "lnbits") {
			// LNbits implementation - lookup by payment hash
			if (!preg_match("/^[A-Za-z0-9_-]{1,128}$/", (string) $hash)) {
				return r_err("invalid hash", null);
			}
			$rpcurl = $host . "/api/v1/payments/" . $hash;
			$headers[] = "X-Api-Key: " . $key;
			
			// Use standard curl_get which handles Tor internally
			$inv = curl_get($rpcurl, null, $headers);
			
			$result = json_decode($inv, true);
			return process_invoice_lookup($imp, $result, isset($result["details"]), $pid, $type, $expiry, $status);
		}
		
		if ($imp === "nwc") {
			// Spark uses request_id for lookups (passed via hash parameter)
			$result = nwc_lookup_invoice($key, $hash);
			$is_valid = !isset($result["error"]) && strtolower((string) ($result["payment_hash"] ?? "")) === strtolower((string) $hash);
			return process_invoice_lookup($imp, $result, $is_valid, $pid, $type, $expiry, $status);
		}

		if ($imp === "spark") {
			// Spark uses request_id for lookups (passed via hash parameter)
			$result = spark_invoice_lookup($key, $hash);
			$is_valid = !isset($result["error"]);
			return process_invoice_lookup($imp, $result, $is_valid, $pid, $type, $expiry, $status);
		}
		return r_err("unable to fetch invoice", null);
	}
	
	// Process the invoice lookup results and return status information if requested
	function process_invoice_lookup($imp, $inv_result, $is_valid, $pid, $type, $expiry, $status) {
		if ($is_valid) {
			// If status is requested, get detailed status info
			if ($status) {
				return invoice_status($imp, $inv_result, $pid, $type, $expiry);
			}
			return strip_preimage($inv_result);
		}
		return r_err("unable to fetch invoice", null);
	}
	
	// Retrieve and format the current status of an invoice based on implementation
	function invoice_status($imp, $dat, $pid, $type, $expiry) {
		if (!$dat) {
			return false;
		}
	
		$proxy_host = $_SERVER["HTTP_HOST"];
		$base_result = [
			"pid" => $pid,
			"rqtype" => $type,
			"proxy" => $proxy_host
		];
	
		// Route to the appropriate implementation-specific handler
		if ($imp === "lnd") {
			return get_lnd_status($dat, $base_result);
		}
		
		if ($imp === "core-lightning") {
			return get_c_lightning_status($dat, $base_result, $expiry);
		}
	
		if ($imp === "lnbits") {
			return get_lnbits_status($dat, $base_result, $expiry);
		}
		
		if ($imp === "nwc") {
			return get_nwc_status($dat, $base_result, $expiry);
		}

		if ($imp === "spark") {
			return get_spark_status($dat, $base_result);
		}
		return false;
	}
	
	// Extract and normalize LND invoice status information
	function get_lnd_status($dat, $base_result) {
		$status = $dat["state"];
		$br_state = "unknown";
		if ($status === "SETTLED") $br_state = "paid";
		if ($status === "OPEN") $br_state = "pending";
		if ($status === "CANCELED") $br_state = "canceled";
		if ($status === "ACCEPTED") $br_state = "accepted";
		
		// Extract relevant fields with defaults for missing values
		$conf = ($br_state === "paid") ? 1 : 0;
		$inv_txcreated = isset($dat["creation_date"]) ? (int)$dat["creation_date"] * 1000 : 0;
		$inv_txtime = isset($dat["settle_date"]) ? (int)$dat["settle_date"] * 1000 : 0;
		$inv_amount = isset($dat["value_msat"]) ? (int)$dat["value_msat"] : 0;
		$inv_amount_paid = isset($dat["amt_paid_msat"]) ? (int)$dat["amt_paid_msat"] : (isset($dat["amt_paid"]) ? (int)$dat["amt_paid"] : 0);
		$inv_hash = isset($dat["r_hash"]) ? lnd_b64_dec($dat["r_hash"]) : null;
	
		return array_merge($base_result, [
			"status" => $br_state,
			"bolt11" => $dat["payment_request"],
			"hash" => $inv_hash,
			"amount" => $inv_amount,
			"amount_paid" => ($br_state === "paid") ? $inv_amount_paid : null,
			"timestamp" => $inv_txcreated,
			"txtime" => $inv_txtime,
			"conf" => $conf
		]);
	}
	
	// Extract and normalize core-lightning invoice status information
	function get_c_lightning_status($dat, $base_result, $expiry) {
		$status = $dat["status"];
		$br_state = "unknown";
		if ($status === "paid") $br_state = "paid";
		if ($status === "unpaid") $br_state = "pending";
		if ($status === "expired") $br_state = "canceled";
		
		// Extract relevant fields with defaults for missing values
		$conf = ($br_state === "paid") ? 1 : 0;
		$inv_txcreated = isset($dat["expires_at"]) ? ((int)$dat["expires_at"] - $expiry) * 1000 : 0;
		$inv_txtime = isset($dat["paid_at"]) ? (int)$dat["paid_at"] * 1000 : 0;
		$inv_amount = isset($dat["amount_msat"]) ? (int)$dat["amount_msat"] : 0;
		$inv_amount_paid = isset($dat["amount_received_msat"]) ? (int)$dat["amount_received_msat"] : 0;
		$inv_hash = isset($dat["payment_hash"]) ? $dat["payment_hash"] : null;
	
		return array_merge($base_result, [
			"status" => $br_state,
			"bolt11" => $dat["bolt11"],
			"hash" => $inv_hash,
			"amount" => $inv_amount,
			"amount_paid" => ($br_state === "paid") ? $inv_amount_paid : null,
			"timestamp" => $inv_txcreated,
			"txtime" => $inv_txtime,
			"conf" => $conf
		]);
	}
	
	// Extract and normalize LNbits invoice status information
	function get_lnbits_status($dat, $base_result, $expiry) {
		$details = $dat["details"];
		$inv_txtime = isset($details["time"]) ? get_timestamp($details["time"]) : 0;
		$expired = ((time() - $inv_txtime) > $expiry);
		$br_state = "unknown";
		if ($details["pending"] == true) $br_state = "pending";
		if ($expired == true) $br_state = "canceled";
		if ($dat["paid"] == true) $br_state = "paid";
		
		// LNbits has a simpler structure than other implementations
		$conf = ($br_state === "paid") ? 1 : 0;
		$inv_amount = isset($details["amount"]) ? (int)$details["amount"] : 0;
	
		return array_merge($base_result, [
			"status" => $br_state,
			"bolt11" => $details["bolt11"],
			"hash" => $details["payment_hash"],
			"amount" => $inv_amount,
			"amount_paid" => ($br_state === "paid") ? $inv_amount : null,
			"timestamp" => $inv_txtime * 1000,
			"txtime" => $inv_txtime * 1000,
			"conf" => $conf
		]);
	}
	
	// Extract and normalize nwc invoice status information
	function get_nwc_status($dat, $base_result, $expiry) {
		$status = $dat["state"];
		$br_state = "unknown";
		if ($status === "settled") $br_state = "paid";
		if ($status === "pending") $br_state = "pending";
		if ($status === "expired") $br_state = "canceled";
		
		// Extract relevant fields with defaults for missing values
		$conf = ($br_state === "paid") ? 1 : 0;
		$inv_txcreated = isset($dat["expires_at"]) ? ((int)$dat["expires_at"] - $expiry) * 1000 : 0;
		$inv_txtime = isset($dat["settled_at"]) ? (int)$dat["settled_at"] * 1000 : 0;
		$inv_amount = isset($dat["amount"]) ? (int)$dat["amount"] : 0;
		$inv_hash = isset($dat["payment_hash"]) ? $dat["payment_hash"] : null;
	
		return array_merge($base_result, [
			"status" => $br_state,
			"bolt11" => $dat["invoice"] ?? $dat["bolt11"] ?? null,
			"hash" => $inv_hash,
			"amount" => $inv_amount,
			"amount_paid" => ($br_state === "paid") ? $inv_amount : null,
			"timestamp" => $inv_txcreated,
			"txtime" => $inv_txtime,
			"conf" => $conf
		]);
	}
	
	// Extract and normalize Spark invoice status information (LND-like format)
	function get_spark_status($dat, $base_result) {
		$status = $dat["state"];
		$br_state = "unknown";
		if ($status === "SETTLED") $br_state = "paid";
		if ($status === "OPEN") $br_state = "pending";
		if ($status === "CANCELED") $br_state = "canceled";
		
		$conf = ($br_state === "paid") ? 1 : 0;
		$inv_txcreated = isset($dat["creation_date"]) ? (int)$dat["creation_date"] * 1000 : 0;
		$inv_txtime = ($br_state === "paid" && isset($dat["settle_date"])) ? (int)$dat["settle_date"] * 1000 : null;
		$inv_amount = isset($dat["value_msat"]) ? (int)$dat["value_msat"] : 0;
		$inv_amount_paid = isset($dat["amt_paid_msat"]) ? (int)$dat["amt_paid_msat"] : 0;
		$inv_hash = isset($dat["r_hash"]) ? lnd_b64_dec($dat["r_hash"]) : null;

		return array_merge($base_result, [
			"status" => $br_state,
			"bolt11" => $dat["payment_request"],
			"hash" => $inv_hash,
			"amount" => $inv_amount,
			"amount_paid" => ($br_state === "paid") ? $inv_amount_paid : null,
			"timestamp" => $inv_txcreated,
			"txtime" => $inv_txtime,
			"conf" => $conf,
			"request_id" => $dat["spark_request_id"] ?? null,
			"transfer_id" => $dat["spark_transfer_id"] ?? null
		]);
	}
	
	// Generate a description hash for LNURL payment metadata
	function d_hash($arr) {
		return hash("sha256", json_encode($arr));
	}
	
	// Encode a hexadecimal value to base64 for LND compatibility
	function lnd_b64_enc($val) {
		if (!$val) return "";
		return base64_encode(hex2bin($val));
	}
	
	// Decode a base64 value to hexadecimal for LND compatibility
	function lnd_b64_dec($val) {
		if (!$val) return "";
		return bin2hex(base64_decode($val));
	}
	
	// Create a simple JSON response object
	function r_obj($dat) {
		return json_encode([
			"ping" => $dat
		], JSON_UNESCAPED_SLASHES);
	}
	
	// Create a detailed JSON response object with cache and version information
	function r_objl2($dat) {
		return json_encode([
			"ping" => [
				"br_cache" => [
					"version" => VERSION
				],
				"br_result" => $dat
			]
		], JSON_UNESCAPED_SLASHES);
	}
	
	// Create an error response object with optional error code
	function r_err($dat, $code) {
		return [
			"error" => [
				"message" => $dat,
				"code" => $code
			],
		];
	}
	
	function get_timestamp($value) {
		if (is_numeric($value)) {
			$intValue = (int)$value;
			if ((string)$intValue === (string)$value && $intValue >= 0) {
				 return $intValue;
			}
		}
		if (is_string($value)) {
			try {
				$dateTime = new DateTime($value);
				$timestamp = $dateTime->getTimestamp();
				if ($timestamp !== false) {
					return $timestamp;
				} else {
					 return false;
				}
	
			} catch (Exception $e) {
				return false;
			}
		}
		return false;
	}