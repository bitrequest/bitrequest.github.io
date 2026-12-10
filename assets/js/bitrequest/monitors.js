$(document).ready(function() {
    // ** Core Request Management: **
    update_request_trigger();
    refresh_request_states();
});

// ** Fetch incoming transactions **

// Attaches event listener to trigger request state updates when .requestsbttn.self is clicked
function update_request_trigger() {
    $(document).on("click", ".requestsbttn .self", function() {
        if (is_scanning()) return;
        scan_pending_requests(true);
    })
}

// Triggers request state updates with delay if URL parameter indicates requests page
function refresh_request_states() {
    const url_params = get_urlparameters();
    if (url_params.xss) {
        return;
    }
    if (url_params.p === "requests") { // only trigger on "requests page"
        setTimeout(function() {
            scan_pending_requests("delay");
        }, 300);
    }
}

// Initializes request state update process by resetting global state and marking active requests
function scan_pending_requests(trigger, active_req_list) {
    if (glob_const.offline) {
        return; // do nothing when offline
    }
    glob_let.rpc_attempts = {}, // reset cache and index
        glob_let.proxy_attempts = {},
        glob_let.tx_list = [], // reset transaction index
        glob_let.statuspush = [];
    const requests = active_req_list || $("#requestlist .rqli").filter(function() {
        return $(this).data("pending") !== "unknown";
    });
    requests.addClass("open");
    process_request_updates(trigger, requests);
}

// Manages request state cache, updates, and UI synchronization based on transaction status
function process_request_updates(trigger, active_requests) {
    glob_let.apikey_fails = false; // reset apikey fails
    const request_data = $("#requestlist li.rqli.open").first().data();
    if (request_data) {
        if (trigger === "loop") {
            process_transaction_data(request_data);
            return;
        }
        const is_delayed = trigger === "delay",
            status_cache = br_get_session("txstatus", true);
        if (status_cache) {
            const cache_age = now_utc() - status_cache.timestamp,
                request_states = status_cache.requeststates;
            if (cache_age > 30000 || empty_obj(request_states)) { //check if cached crypto rates are expired (check every 30 seconds on page refresh or when opening request page)
                active_requests.addClass("scan");
                process_transaction_data(request_data, is_delayed);
                return;
            }
            if (trigger === true) {
                return;
            }
            // Only update on page refresh
            // parse cached transaction data
            $.each(request_states, function(index, state) {
                const current_list = $("#" + CSS.escape(state.requestid)),
                    current_data = current_list.data();
                if (current_data) {
                    const pending_status = current_data.pending;
                    if (pending_status === "scanning" || pending_status === "polling") {
                        const status_panel = current_list.find(".pmetastatus"),
                            transaction_list = current_list.find(".transactionlist");
                        status_panel.text(state.status);
                        transaction_list.empty();
                        add_historical_data(transaction_list, state.transactions);
                        current_list.addClass("pmstatloaded");
                    }
                }
            });
            return;
        }
        active_requests.addClass("scan");
        process_transaction_data(request_data, is_delayed);
        return;
    }
    if (!empty_obj(glob_let.statuspush)) {
        const tx_states = br_get_session("txstatus", true);
        if (tx_states) {
            const txs = tx_states.requeststates,
                txid = sha_sub(JSON.stringify(txs), 15), // hash arrays to compare for changes
                new_tx_id = sha_sub(JSON.stringify(glob_let.statuspush), 15);
            if (txid !== new_tx_id) { // check for updates
                // Only save on status updates
                save_requests();
            }
        } else {
            save_requests();
        }
        const status_object = {
            "timestamp": now_utc(),
            "requeststates": glob_let.statuspush
        };
        br_set_session("txstatus", status_object, true);
        clearscan();
    }
}

// Processes transaction data and initiates API calls with rate limiting protection
function process_transaction_data(rd, dl) {
    const rdo = tx_data(rd);
    if (rdo.pending === "scanning" || rdo.pending === "polling") {
        if (dl) {
            const delay = 10000,
                monitor_timer_cache = br_get_session("monitor_timer"),
                monitor_timer = monitor_timer_cache ? parseInt(monitor_timer_cache, 10) : delay,
                time_since_last = now_utc() - monitor_timer;
            if (time_since_last < delay) { // prevent over scanning
                play_audio("funk");
                clearscan();
                return;
            }
            br_set_session("monitor_timer", now_utc());
        }
        const api_info = check_api(rd.payment),
            api_data = api_info.data,
            current_list = rdo.thislist;
        current_list.addClass("loading").removeClass("pmstatloaded");
        route_network_request(rd, api_data, rdo);
        return;
    }
    const transaction_list = rdo.transactionlist;
    if (transaction_list) {
        transaction_list.find("li").each(function(index) {
            glob_let.tx_list.push($(this).data("txhash")); //index transaction id's
        });
        finalize_request_state(rdo);
    }
}

// Processes final state updates and transaction data after API request completion
function finalize_request_state(rdo) {
    if (rdo.source !== "requests") return;
    const current_list = rdo.thislist;
    if (current_list && current_list.hasClass("scan")) {
        current_list.removeClass("scan open loading").addClass("pmstatloaded");
        const request_id = rdo.requestid,
            transaction_list = rdo.transactionlist,
            transaction_items = transaction_list.children("li");
        if (transaction_items.length) {
            const transaction_push = [];
            transaction_items.each(function() {
                const current_node = $(this),
                    current_data = current_node.data();
                if (current_data) {
                    transaction_push.push(current_data);
                    if (!current_node.attr("title")) {
                        const history_string = format_transaction_details(current_data);
                        if (history_string) {
                            current_node.append(wrap_historic_data(history_string)).attr("title", history_string);
                        }
                    }
                }
            });
            const status_panel = current_list.find(".pmetastatus"),
                status_box = {
                    "requestid": request_id,
                    "status": status_panel.attr("data-count"),
                    "transactions": transaction_push
                };
            glob_let.statuspush.push(status_box);
        } else {
            const status_box = {
                "requestid": request_id,
                "status": 0
            };
            glob_let.statuspush.push(status_box);
        }
        process_request_updates("loop");
    }
}

// ** Network and API Handling: **

// Routes requests to appropriate handlers based on payment type and network availability
function route_network_request(rd, api_data, rdo) {
    if (api_data) {
        const src = rdo.source;
        if (src === "requests") {
            const current_list = rdo.thislist;
            if (current_list) {
                current_list.removeClass("no_network");
                const transaction_list = rdo.transactionlist;
                if (transaction_list) {
                    transaction_list.empty();
                }
            }
        }
        if (rd.eth_layer2) {
            route_layer2_api_request(rd, rdo);
            return;
        }
        if (rd.lightning && rdo.source === "requests") {
            process_lightning_payment(rd, api_data, rdo);
            return;
        }
        route_api_request(rd, api_data, rdo);
        return;
    }
    console.error("error", "no api data available");
}

// Provider-keyed handlers. Looked up via api_data.name.
const CRYPTO_API_DISPATCH_BY_PROVIDER = {
    "mempool.space": (rd, ad, rdo) => mempoolspace_rpc_init(rd, ad, rdo, false),
    "blockchain.info": current_block_height,
    "blockcypher": process_blockcypher_transactions,
    "etherscan": (rd, ad, rdo) => scan_layer2_transactions(rd, ad, rdo, null, 1),
    "alchemy": initialize_alchemy_scan,
    "ethplorer": process_ethereum_transactions,
    "blockchair": blockchair_fetch,
    "dash.org": process_dash_transactions
};

// Coin-specific scanners. Looked up via rd.payment.
const CRYPTO_API_DISPATCH_BY_PAYMENT = {
    "nimiq": process_nimiq_transactions,
    "kaspa": initialize_kaspa_scan,
    "monero": init_monero_scan
};

// Direct-RPC dispatch (no third-party API in api_data.api). Keyed by payment type.
const BLOCKCHAIN_RPC_DISPATCH = {
    "ethereum": infura_txd_rpc,
    "nano": nano_rpc,
    "monero": init_monero_scan
    // BTC-family handled via is_btchain() check below
};

function route_api_request(rd, api_data, rdo) {
    const request_id = rd.requestid || "";
    glob_let.rpc_attempts[sha_sub(request_id + api_data.url, 15)] = true;
    if (api_data.api) {
        route_crypto_api(rd, api_data, rdo);
        return;
    }
    route_blockchain_rpc(rd, api_data, rdo);
}

// Routes cryptocurrency requests to specific API endpoints based on provider capabilities.
// Invariant: CRYPTO_API_DISPATCH_BY_PROVIDER (keyed on api_data.name) and
// CRYPTO_API_DISPATCH_BY_PAYMENT (keyed on rd.payment) have disjoint keyspaces — the
// payment-routed coins (nimiq/kaspa/monero) use bespoke providers absent from the
// provider table, so no request resolves in both. The provider-first || precedence is
// therefore unambiguous. If a payment-routed coin ever also gains a provider-table
// provider, that precedence becomes load-bearing — add an explicit handler key then.
function route_crypto_api(rd, api_data, rdo) {
    const handler = CRYPTO_API_DISPATCH_BY_PROVIDER[api_data.name] ||
        CRYPTO_API_DISPATCH_BY_PAYMENT[rd.payment];
    if (handler) {
        handler(rd, api_data, rdo);
        return;
    }
    finalize_request_state(rdo);
}

// Routes requests to appropriate RPC endpoints for Bitcoin, Ethereum, and Nano networks
function route_blockchain_rpc(rd, api_data, rdo) {
    if (is_btchain(rd.payment)) {
        current_block_height(rd, api_data, rdo);
        return;
    }
    // ERC20 tokens take the ethereum RPC path
    if (rd.erc20 === true) {
        BLOCKCHAIN_RPC_DISPATCH.ethereum(rd, api_data, rdo);
        return;
    }
    const handler = BLOCKCHAIN_RPC_DISPATCH[rd.payment];
    if (handler) {
        handler(rd, api_data, rdo);
        return;
    }
    finalize_request_state(rdo);
}

// Processes transaction scan results and handles Ethereum L2, confirmations, and UI updates based on match type
function process_scan_results(rd, api_data, rdo, tx_details, l2) {
    glob_let.apikey_fails = false;
    const src = rdo.source,
        pending = rdo.pending,
        tx_hash = tx_details.txhash || rd.txhash;
    if (src === "requests") {
        const current_list = rdo.thislist;
        if (current_list) {
            current_list.removeClass("no_network");
        }
    }
    if (tx_details) {
        if (!tx_hash) return;
        const eth_layer2 = tx_details.eth_layer2;
        if (src === "requests") {
            if (eth_layer2) {
                const has_l2 = rd.eth_layer2;
                if (!has_l2) {
                    // save eth l2 chain
                    rd.eth_layer2 = eth_layer2;
                }
            }
            validate_payment_amounts(rd, rdo);
            return;
        }
        if (pending === "scanning") {
            const tx_exists = get_requestli("txhash", tx_hash); // scan pending tx's to prevent duplicates, mempool tx's don't have correct timestamps
            if (tx_exists.length) {
                // duplicate
                return;
            }
            if (eth_layer2) { // Eth layer 2
                initialize_network_status(api_data, "paid");
                if (src === "l2_scanning" || src === "addr_polling") {
                    glob_const.html.addClass("blurmain_payment");
                    glob_const.paymentpopup.addClass("active");
                    closeloader();
                } else {
                    return;
                }
            }
            if (src === "post_scan") {
                glob_const.html.addClass("blurmain_payment");
                glob_const.paymentpopup.addClass("active");
                closeloader();
            }
            force_close_socket().then(() => {
                start_transaction_monitor(tx_details, api_data);
            });
            return;
        }
        if (src === "tx_polling" || src === "l2_polling") {
            if (over_budget(rdo, "polling")) return // prevent overflow
            route_transaction_monitor(tx_details, api_data);
        }
        return;
    }
    if (src === "requests" || src === "addr_polling") {
        if (rd.erc20 || rd.payment === "ethereum") {
            if (!l2) {
                // Init eth layer 2's
                route_layer2_api_request(rd, rdo);
                return;
            }
        }
        if (src === "requests") {
            finalize_request_state(rdo);
        }
        return;
    }
    if (src === "post_scan") {
        cancel_post_scan();
        return;
    }
    if ((src === "tx_polling" || src === "l2_polling") && is_openrequest() && request?.requestid === rdo.requestid) {
        if (src === "tx_polling") {
            monitor_main_chain(rdo.txdat, api_data);
            return;
        }
        monitor_layer2(api_data.network, api_data);
    }
}

// ** Error Handling: **

// Processes API scan failures and routes to appropriate error handlers based on network type
function handle_scan_failure(error_obj, rd, api_data, rdo, l2) {
    const src = rdo.source;
    if (src === "requests") {
        const current_list = rdo.thislist;
        if (current_list) {
            mark_network_failure(current_list, rdo.statuspanel);
        }
    }
    if (api_data === "ln") {
        extract_error_details(error_obj);
        return;
    }
    if (l2 && src === "l2_scanning") {
        handle_socket_fails(api_data, rd.address, rdo.ping_id, l2);
        return;
    }
    handle_api_failure(rd, rdo, error_obj, api_data, l2);
    return;
}

// Updates UI elements to indicate network connectivity failure
function mark_network_failure(current_list, status_panel) {
    current_list.addClass("no_network");
    status_panel.attr("data-count", 0).text("0");
}

// Manages API failure scenarios by attempting fallback options and proxy switching
function handle_api_failure(rd, rdo, error_obj, api_data, l2) {
    const src = rdo.source,
        error_details = extract_error_details(error_obj),
        timeout = rdo.timeout;

    function next_proxy(type) { // try next proxy
        if (type === "api_fail" && (error_details.apikey || glob_let.apikey_fails)) return false; // only try next proxy if api key is expired or missing
        if (get_next_proxy()) {
            if (src === "addr_polling") {
                start_address_monitor(timeout, api_data, true);
                return true;
            }
            if (src === "tx_polling" || src === "l2_polling") {
                if (request) {
                    start_transaction_monitor({
                        "txhash": request.txhash,
                        "setconfirmations": request.set_confirmations,
                        "eth_layer2": request.eth_layer2
                    }, api_data, true);
                    return true;
                }
            }
            if (l2) {
                route_layer2_api_request(rd, rdo, api_data);
                return true;
            }
            route_api_request(rd, api_data, rdo);
            return true;
        }
        return false;
    }
    if (error_obj && error_obj.is_proxy) { // Try next proxy if proxy fails
        if (next_proxy("proxy_fail")) {
            return;
        }
        no_results(rdo, src, api_data, error_details);
        return;
    }
    if (!api_data) {
        show_api_error(false, error_details);
        if (src === "requests") {
            finalize_request_state(rdo);
            return;
        }
        stop_monitors();
        socket_info(api_data, false);
        notify(tl("websocketoffline"), 500000, "yes");
        return;
    }
    const request_id = rd.requestid,
        payment = rd.payment;
    if (l2) {
        const next_l2_api = get_next_layer2_api(payment, api_data, request_id, l2, rdo);
        if (next_l2_api) {
            // Scan eth layer 2
            if (src === "requests") {
                route_layer2_api_request(rd, rdo, next_l2_api);
                return;
            }
            if (src === "l2_polling") {
                monitor_layer2(l2, next_l2_api, true);
                return;
            }
        }
    } else {
        const next_rpc = get_next_rpc(payment, api_data, request_id, null, rdo);
        if (next_rpc) {
            switch_rpc_endpoint(rd, rdo, next_rpc, timeout);
            return;
        }
        if (rd.erc20 || payment === "ethereum") {
            // Init eth layer 2
            route_layer2_api_request(rd, rdo);
            return;
        }
    }
    if (next_proxy("api_fail")) { // Try next proxy after trying all api's
        return;
    }
    no_results(rdo, src, api_data, error_details);
}

// Renders API error messages with optional API key management UI
function show_api_error(api_source, error_obj) {
    if (!error_obj) return;
    const error_data = error_obj || {
        "errorcode": null,
        "errormessage": "errormessage"
    };
    if ($("#dialogbody .doselect").length) {
        return
    }
    if (api_source) {
        const key_fail = error_data.apikey === true,
            error_message = escape_html(error_data.errormessage),
            error_code = error_data.errorcode ? "Error: " + error_data.errorcode : "",
            api_button = key_fail ? "<div id='add_api' data-api='" + api_source + "' class='button'>" + tl("addapikey", {
                "apisrc": api_source
            }) + "</div>" : "",
            try_other = api_source ? "<span id='proxy_dialog' class='ref'>" + tl("tryotherproxy") + "</span>" : "",
            content = "<h2 class='icon-blocked'>" + error_code + "</h2><p class='doselect'><strong>" + tl("error") + ": " + error_message + "<br/><br/>" + try_other + "</p>" + api_button;
        popdialog(content, "canceldialog");
    }
}

// Extracts and normalizes error information from various API response formats
function extract_error_details(error_obj, string) {
    if (!error_obj) return {
        "errormessage": "unknown"
    };
    if (typeof error_obj === "string") {
        return {
            "errormessage": error_obj
        };
    }
    const errorcode = error_obj.code ??
        error_obj.status ??
        error_obj.error_obj_code ??
        error_obj.error?.code ??
        error_obj.error?.status ??
        error_obj.error ?? 0,
        errormessage = error_obj.message ??
        error_obj.error_obj_message ??
        error_obj.responseText ??
        error_obj.statusText ??
        error_obj.type ??
        error_obj.error_obj ??
        error_obj.result ??
        error_obj.error?.responseJSON?.detail?.[0]?.msg ??
        error_obj.error?.message ??
        error_obj.error?.statusText ??
        error_obj.error ?? null,
        api_key_check = (errormessage && typeof errormessage === "string") ? (errormessage.indexOf("API Key") > -1 || errormessage.indexOf("API calls limits have been reached") > -1 || errormessage.indexOf("Limits reached") > -1) : false,
        apikey = (
            errorcode === 101 || // fixer
            errorcode === 402 || // blockchair
            errorcode === 403 || errorcode === 1 || // ethplorer => invalid or missing API key
            errorcode === 1001 || // coinmarketcap => invalid API key
            errorcode === 1002 || // coinmarketcap => missing API key
            api_key_check
        ),
        error_details = {
            errorcode,
            errormessage,
            apikey
        },
        is_proxy = (error_obj.is_proxy) ? "proxy " : "";
    console.error("API " + is_proxy + "error:", error_details);
    if (apikey) {
        glob_let.apikey_fails = true;
    }
    if (errormessage) {
        if (string) {
            const err_string = (errorcode) ? errorcode + " : " : "";
            return escape_html(err_string + errormessage);
        }
        return error_details;
    }
    return false;
}

// Triggers error dialogs for API-related failures
function fail_dialogs(api_source, error_obj) {
    const error_details = extract_error_details(error_obj);
    show_api_error(api_source, error_details);
}

// Displays error notifications when all API and proxy attempts fail
function no_results(rdo, src, api_data, error_details) {
    const rpc_id = api_data.name || api_data.url || "unknown";
    show_api_error(rpc_id, error_details);
    if (src === "requests") {
        finalize_request_state(rdo);
        return;
    }
    stop_monitors();
    socket_info(api_data, false);
    notify(tl("websocketoffline"), 500000, "yes");
}

// ** API Management: **

// Shared internal: given an endpoint list and the current entry, returns the
// next entry (with wraparound) that hasn't already been tried for this request,
// or false if every entry is exhausted.
function next_unused_endpoint(list, match_field, match_value, cache_key) {
    const list_length = list.length;
    if (!list_length) return false;
    const current_index = list.findIndex(option => option[match_field] === match_value),
        next = list[(current_index + 1) % list_length];
    if (glob_let.rpc_attempts[cache_key(next)] !== true) {
        return next;
    }
    return false;
}

// Retrieves next available Layer 2 API endpoint while preventing overflow
function get_next_layer2_api(this_payment, api_data, request_id, l2, rdo) {
    if (glob_const.offline) return false; // do not bother when offline
    if (over_budget(rdo, "l2")) return false // prevent overflow
    const api_settings = q_obj(get_coinsettings(this_payment), "layer2.options." + l2 + ".apis");
    if (api_settings) {
        const api_list = api_settings.apis;
        if (api_list) {
            const rq_id = request_id || "";
            return next_unused_endpoint(api_list, "name", api_data.name, next => sha_sub(rq_id + next.url + l2, 15));
        }
    }
    return false;
}

// Retrieves next available RPC endpoint while preventing overflow
// rdo is optional — the Monero setup path (handle_xmr_rpc_fails, monero_setup_fail)
// calls this before an rdo exists, in which case we fall back to the
// request-scoped budget.
function get_next_rpc(this_payment, api_data, request_id, l2, rdo) {
    if (glob_const.offline) return false; // do not bother when offline
    if (rdo ? over_budget(rdo, "rpc") : over_budget_request("rpc")) return false; // prevent overflow
    const api_settings = cs_node(this_payment, "apis", true);
    if (api_settings) {
        const api_list = api_settings.apis,
            rpc_list = api_settings.options,
            combined_list = (rpc_list && rpc_list.length) ? [...api_list, ...rpc_list] : api_list;
        if (combined_list) {
            const rq_id = request_id || "",
                l2_prefix = l2 || "";
            return next_unused_endpoint(combined_list, "url", api_data.url, next => sha_sub(rq_id + next.url + l2_prefix, 15));
        }
    }
    return false;
}

// Routes requests to next available RPC endpoint based on request source type
function switch_rpc_endpoint(rd, rdo, next_rpc, timeout) {
    const src = rdo.source;
    if (src === "addr_polling") {
        start_address_monitor(timeout, next_rpc, true);
        return;
    }
    if (src === "tx_polling") {
        monitor_main_chain(rdo.txdat, next_rpc, true);
        return;
    }
    if (src === "post_scan") {
        post_scan(rd, next_rpc, rdo);
        return;
    }
    route_api_request(rd, next_rpc, rdo);
}

// Updates request data with current API source information
function update_api_source(rdo, api_data) {
    if (rdo.source === "requests") {
        display_api_source(rdo.thislist, api_data);
    }
}

// Updates UI with API source details and connection status indicators
function display_api_source(current_list, api_data) {
    const api_url = api_data.url,
        provider_name = api_data.name,
        api_source = (provider_name === "mempool.space" || provider_name === "xmr_node" || provider_name === "electrum" || provider_name === "nano") ? api_url : provider_name;
    current_list.data("source", api_source).find(".api_source").html("<span class='src_txt' title='" + escape_attr(api_url) + "'>" + tl("source") + ": " + escape_html(truncate_middle(api_source, 15, 18, 41)) + "</span><span class='icon-wifi-off'></span><span class='icon-connection'></span>");
}

// ** Transaction Processing: **

// Creates and returns a formatted transaction list item with confirmation status
function create_transaction_item(tx_details) {
    const tx_hash = tx_details.txhash;
    if (!tx_hash) return null;
    const crypto_value = tx_details.ccval,
        crypto_value_rounded = trimdecimals(crypto_value, 6),
        transaction_time = tx_details.transactiontime,
        confirmations = Number(tx_details.confirmations) || 0,
        set_confirmations = tx_details.setconfirmations,
        crypto_symbol = tx_details.ccsymbol,
        formatted_crypto_symbol = crypto_symbol ? escape_html(String(crypto_symbol).toUpperCase()) : "",
        is_lightning = tx_hash && tx_hash.slice(0, 9) === "lightning",
        lightning_icon = is_lightning ? " <span class='icon-power'></span>" : "",
        value_string = (is_lightning && !confirmations) ? "" : crypto_value_rounded + " " + formatted_crypto_symbol + lightning_icon,
        formatted_date = transaction_time ? short_date(transaction_time) : "",
        no_confirmation_requirement = set_confirmations === false,
        instant_lock = tx_details.instant_lock,
        is_confirmed = instant_lock || no_confirmation_requirement || (confirmations && confirmations >= set_confirmations),
        confirmation_count = no_confirmation_requirement ? "" : confirmations + " / " + set_confirmations + " " + tl("confirmations"),
        confirmation_title = instant_lock ? "instant_lock" : confirmation_count,
        unconfirmed_text = tl("unconfirmedtx"),
        checked_span = "<span class='icon-checkmark' title='" + confirmation_title + "'></span>",
        confirmation_span = is_confirmed ? checked_span : confirmations ? "<div class='txli_conf' title='" + confirmation_title + "'><div class='confbar'></div><span>" + confirmation_title + "</span></div>" :
        "<div class='txli_conf unconfirmed' title='" + unconfirmed_text + "'><div class='confbar'></div><span>" + unconfirmed_text + "</span></div>",
        tx_list_item = $("<li><div class='txli_content'>" + formatted_date + confirmation_span + "<div class='txli_conf txl_canceled'><span class='icon-blocked'></span>" + tl("canceled") + "</div><span class='tx_val'> + " + value_string + " <span class='icon-eye show_tx linkcolor' title='view on blockexplorer'></span></span></div></li>");
    if (glob_let.tx_list.includes(tx_hash)) { // check for indexed transaction id's
        return null;
    }
    glob_let.tx_list.push(tx_hash);
    return tx_list_item;
}

// Generates HTML wrapper for historic transaction metadata
function wrap_historic_data(data) {
    return "<div class='historic_meta'>" + escape_html(data).split("\n").join("<br/>") + "</div>";
}

// Generates detailed transaction information string for tooltip display
function format_transaction_details(data) {
    const historic = data.historic;
    let historic_details = "";
    if (historic && historic.price) {
        const timestamp = historic.timestamp,
            price = historic.price,
            fiat_source = historic.fiatapisrc,
            crypto_source = historic.apisrc,
            local_symbol = historic.lcsymbol,
            local_eur_rate = historic.lcrate,
            usd_eur_rate = historic.usdrate,
            local_usd_rate = 1 / (local_eur_rate / usd_eur_rate),
            local_crypto_rate = price / local_usd_rate,
            local_value = data.ccval * local_crypto_rate,
            crypto_symbol_upper = data.ccsymbol ? data.ccsymbol.toUpperCase() : data.ccsymbol,
            local_symbol_upper = local_symbol ? local_symbol.toUpperCase() : local_symbol,
            local_rate_info = local_symbol_upper === "USD" ? "" : crypto_symbol_upper + "-" + local_symbol_upper + ": " + local_crypto_rate.toFixed(6) + "\n" + local_symbol_upper + "-USD: " + local_usd_rate.toFixed(2);
        // set historic data
        historic_details = "Historic data (" + fulldateformat(new Date(timestamp), langcode) + "):\n" +
            "Fiatvalue: " + local_value.toFixed(2) + " " + local_symbol_upper + "\n" +
            crypto_symbol_upper + "-USD: " + price.toFixed(6) + "\n" +
            local_rate_info + "\n" +
            "Source: " + fiat_source + "/" + crypto_source + "\n";
    }
    const confirmation_details = data.confirmations ? data.confirmations + "/" + data.setconfirmations : tl("unconfirmedtx"),
        confirmation_var = data.instant_lock ? "(instant_lock)" : confirmation_details,
        confirmation_info = data.setconfirmations === false ? "" : "Confirmations: " + confirmation_var,
        layer2_source = data.eth_layer2 ? "\nNetwork: " + data.eth_layer2 : "",
        title_string = historic_details + confirmation_info + layer2_source;
    return title_string.length ? title_string : false;
}

// Validates received cryptocurrency or fiat amounts against requested amounts and updates transaction status
function validate_payment_amounts(rd, rdo) {
    const current_list = rdo.thislist,
        transaction_items = current_list.find(".transactionlist li"),
        transaction_count = transaction_items.length;
    if (transaction_count) {
        const last_transaction = transaction_items.last(),
            first_transaction_time = last_transaction.data("transactiontime");
        if (first_transaction_time) {
            const is_crypto = rd.iscrypto,
                pending_status = rd.pending,
                set_confirmations = rd.set_confirmations || 1, // set minimum confirmations to 1
                first_transaction = transaction_items.first(),
                first_confirmations = first_transaction.data("confirmations"),
                no_conf = rd.no_conf || first_confirmations === false,
                conf = no_conf ? 0 : first_confirmations,
                latest_transaction_time = first_transaction.data("transactiontime"),
                first_time_offset = parseInt(now_utc() - first_transaction_time),
                last_time_offset = parseInt(now_utc() - latest_transaction_time),
                is_recent = (first_time_offset < 300000 && last_time_offset < 300000),
                crypto_amount = parseFloat(rd.cc_amount),
                amount_margin = is_crypto ? 0.995 : 0.97,
                xrates = is_crypto ? null : br_get_session("xrates_" + rd.currencysymbol, true),
                cc_rate = xrates ? xrates.ccrate : null,
                min_accept_cc = cc_rate ? Math.max(0, Math.min(crypto_amount * amount_margin, crypto_amount - 0.10 / cc_rate)) : crypto_amount * amount_margin; // fiat: same 3% / 10¢ rule as the historic path
            let recent_data = false,
                transaction_counter = 0,
                crypto_status = "pending",
                crypto_pending = pending_status,
                is_crypto_confirmed = false,
                crypto_confirmations = 0,
                paymenttimestamp,
                crypto_transaction_hash,
                total_crypto_amount = 0,
                fiat_value = rd.fiatvalue,
                all_confirmed = true;
            if (is_crypto || is_recent) {
                const transaction_reverse = transaction_count > 1 ? transaction_items.get().reverse() : transaction_items;
                $(transaction_reverse).each(function(index) {
                    transaction_counter++;
                    const current_transaction = $(this),
                        transaction_data = current_transaction.data(),
                        correction_confirmations = transaction_data.instant_lock ? 0 : set_confirmations; // correction if dash instant_lock
                    crypto_confirmations = transaction_data.confirmations,
                        paymenttimestamp = transaction_data.transactiontime,
                        crypto_transaction_hash = transaction_data.txhash;
                    total_crypto_amount += parseFloat(transaction_data.ccval) || 0, // sum of outputs
                        all_confirmed = all_confirmed && (crypto_confirmations >= correction_confirmations || no_conf || transaction_data.setconfirmations === false); // check all confirmations + whitelist for currencies unable to fetch confirmations
                    if (total_crypto_amount >= min_accept_cc) { // compensation for small fluctuations in rounding amount
                        current_transaction.prevAll().remove();
                        is_crypto_confirmed = Boolean(all_confirmed);
                        return false;
                    }
                });
                if (transaction_counter) {
                    update_transaction_count(rdo.statuspanel, transaction_counter);
                }
                const conf_bar = transaction_items.find(".confbar");
                if (conf_bar.length) {
                    conf_bar.each(function(i) {
                        animate_confbar($(this), i);
                    });
                };
                if (total_crypto_amount >= min_accept_cc) { // compensation for small fluctuations in rounding amount
                    if (is_crypto_confirmed === false) { // check confirmations outside the loop
                        crypto_status = "pending",
                            crypto_pending = transaction_count === 1 && crypto_transaction_hash ? "polling" : pending_status; // switch to tx polling if there's only one transaction and txhash is known
                    } else {
                        crypto_status = "paid",
                            crypto_pending = "no";
                    }
                } else {
                    crypto_status = "insufficient",
                        crypto_pending = "scanning";
                }
            }
            if (is_recent && !is_crypto) { // get local fiat rates when request is less then 5 minutes old
                const crypto_symbol = rd.currencysymbol,
                    exchange_rates = br_get_session("exchangerates", true),
                    crypto_exchange_rates = br_get_session("xrates_" + crypto_symbol, true);
                if (exchange_rates && crypto_exchange_rates) {
                    const fiat_exchange_rates = exchange_rates.fiat_exchangerates,
                        local_exchange_rate = fiat_exchange_rates ? fiat_exchange_rates[rd.fiatcurrency] : null,
                        usd_eur_exchange_rate = fiat_exchange_rates ? fiat_exchange_rates.usd : null;
                    if (local_exchange_rate && usd_eur_exchange_rate) {
                        const usd_rate = crypto_exchange_rates.ccrate || null;
                        if (usd_rate) {
                            const usd_value = total_crypto_amount * usd_rate,
                                eur_value = usd_value / usd_eur_exchange_rate;
                            fiat_value = eur_value * local_exchange_rate,
                                recent_data = true;
                        }
                    }
                } else {
                    init_fiat_history(rd, rdo, conf, latest_transaction_time, first_transaction_time);
                    return;
                }
            }
            if (is_crypto || recent_data) {
                update_request({
                    "requestid": rd.requestid,
                    "status": crypto_status,
                    "receivedamount": total_crypto_amount,
                    "fiatvalue": fiat_value,
                    paymenttimestamp,
                    "txhash": crypto_transaction_hash,
                    "confirmations": crypto_confirmations,
                    "pending": crypto_pending,
                    "lightning": rd.lightning
                }, false);
                finalize_request_state(rdo);
                return;
            }
            init_fiat_history(rd, rdo, conf, latest_transaction_time, first_transaction_time);
            return;
        }
    }
    finalize_request_state(rdo);
}

// Updates and displays the transaction count in the UI status panel with reset functionality
function update_transaction_count(status_panel, count) {
    if (count === "reset") {
        status_panel.attr("data-count", 0).text("+ " + 0);
        return;
    }
    if (!count) return;
    status_panel.attr("data-count", count).text("+ " + count);
    if (count > 1) {
        status_panel.closest(".rqli").find(".metalist .show_tx").hide();
    }
}

// ** Historical Data Processing: **

// Triggers historical fiat data retrieval for transactions based on confirmation status
function init_fiat_history(rd, rdo, latestconf, latest_input, firstinput) {
    const latestinput = Number(latest_input),
        latest_input_conf = latestinput + (Number(latestconf) || 0),
        cache_prefix = "historic_" + rd.requestid,
        cache_timestamp = br_get_session(cache_prefix), // set to small amount to trigger lookup exchange rates
        historic_cache = parseInt(cache_timestamp) || 1,
        historic_key = latest_input_conf > historic_cache ? latest_input_conf : historic_cache;
    if (historic_key > historic_cache) { //new input detected; call historic api
        br_remove_session(cache_prefix); // remove historic price cache
        const historic_payload = $.extend({}, rd, {
                latestinput,
                historic_key,
                firstinput
            }),
            api_list = "historic_fiat_price_apis",
            fiat_api = $("#fiatapisettings").data("selected"),
            fiat_api_default = (fiat_api === "coingecko" || fiat_api === "coinbase") ? "fixer" : fiat_api; // exclude coingecko api"
        glob_let.api_attempt[api_list] = {}; // reset global historic fiat price api attempt
        fetch_fiat_rates(historic_payload, rdo, api_list, fiat_api_default);
        return;
    }
    const historic_tx = br_get_session("historic_tx_" + rd.requestid, true); // re-attach cached historic data for tooltips
    if (historic_tx) {
        rdo.transactionlist.children("li").each(function() {
            const historic_object = historic_tx[$(this).data("txhash")];
            if (historic_object) $(this).data("historic", historic_object);
        });
    }
    finalize_request_state(rdo);
}

// Shared .fail handler for historic-rates API chains. Both fetch_fiat_rates
function historic_fail_chain(opts) {
    // opts: { api_list, current_api, retry_self, retry_with_next, fail_label, rdo }
    return function(xhr, stat, err) {
        const try_next_proxy = function() {
            if (get_next_proxy()) {
                opts.retry_self();
                return true;
            }
            return false;
        };
        if (is_proxy_fail(this.url) && try_next_proxy()) {
            return;
        }
        const next_api = try_next_api(opts.api_list, opts.current_api);
        if (next_api) {
            opts.retry_with_next(next_api);
            return;
        }
        if (try_next_proxy()) {
            return;
        }
        const error = xhr || stat || err;
        fail_dialogs(opts.fail_label, {
            error
        });
        finalize_request_state(opts.rdo);
    };
}

// Retrieves historical fiat exchange rates from specified API with fallback options
function fetch_fiat_rates(rd, rdo, api_list, fiat_api) {
    glob_let.api_attempt[api_list][fiat_api] = true;
    const fiat_currency = rd.fiatcurrency;
    if (fiat_currency) {
        const currency_symbol = fiat_currency.toUpperCase(),
            payload = get_historic_fiatprice_api_payload(fiat_api, currency_symbol, rd.latestinput);
        api_proxy({
            "api": fiat_api,
            "search": payload,
            "cachetime": 86400,
            "cachefolder": "1d",
            "params": {
                "method": "GET"
            }
        }).done(function(e) {
            const data = br_result(e).result;
            if (data) {
                if (data.error) {
                    const next_historic = try_next_api(api_list, fiat_api);
                    if (next_historic) {
                        fetch_fiat_rates(rd, rdo, api_list, next_historic);
                        return;
                    }
                    fail_dialogs(fiat_api, {
                        "error": data.error
                    });
                    finalize_request_state(rdo);
                    return;
                }
                let usd_eur = false,
                    usd_local = false,
                    usd_rate = false,
                    local_rate = false;
                if (fiat_api === "currencylayer") {
                    usd_eur = q_obj(data, "quotes.USDEUR"),
                        usd_local = q_obj(data, "quotes.USD" + currency_symbol);
                    if (usd_eur && usd_local) {
                        usd_rate = 1 / usd_eur,
                            local_rate = usd_local * usd_rate;
                    }
                } else {
                    usd_rate = q_obj(data, "rates.USD"),
                        local_rate = q_obj(data, "rates." + currency_symbol);
                }
                if (usd_rate && local_rate) {
                    const currency_rate = currency_symbol === "EUR" ? 1 : local_rate,
                        init_api_list = "historic_crypto_price_apis";
                    glob_let.api_attempt[init_api_list] = {};
                    fetch_crypto_rates(rd, rdo, fiat_api, init_api_list, "coinmarketcap", currency_rate, usd_rate, currency_symbol); // kick off with coinmarketcap API
                    return;
                }
                const next_historic = try_next_api(api_list, fiat_api);
                if (next_historic) {
                    fetch_fiat_rates(rd, rdo, api_list, next_historic);
                    return;
                }
            }
            fail_dialogs(fiat_api, {
                "error": "unable to fetch " + currency_symbol + " exchange rate"
            });
            finalize_request_state(rdo);
        }).fail(historic_fail_chain({
            api_list,
            "current_api": fiat_api,
            "retry_self": () => fetch_fiat_rates(rd, rdo, api_list, fiat_api),
            "retry_with_next": (next_api) => fetch_fiat_rates(rd, rdo, api_list, next_api),
            "fail_label": fiat_api,
            rdo
        }));
        return;
    }
    finalize_request_state(rdo);
}

// Constructs API-specific URL parameters for historical fiat price requests
function get_historic_fiatprice_api_payload(fiat_api, currency_symbol, latestinput) {
    const formatted_date = form_date(latestinput),
        payload = (fiat_api === "fixer") ? formatted_date + "?symbols=" + currency_symbol + ",USD" :
        (fiat_api === "currencylayer") ? "historical?date=" + formatted_date :
        formatted_date + "?base=EUR"; // <- exchangeratesapi
    return payload;
}

// Converts timestamp to YYYY-MM-DD format for API requests
function form_date(latestinput) {
    const date_object = new Date(parseFloat(latestinput)),
        month_raw = date_object.getUTCMonth() + 1,
        day_raw = date_object.getUTCDate(),
        year = date_object.getUTCFullYear(),
        month = month_raw < 10 ? "0" + month_raw : month_raw,
        day = day_raw < 10 ? "0" + day_raw : day_raw;
    return year + "-" + month + "-" + day;
}

// Per-provider historic-rate API config. Each entry owns:
const HISTORIC_CRYPTO_API = {
    "coincodex": {
        "coin_id": (rd) => rd.currencysymbol,
        "payload": (coin_id, start, end) => get_payload_historic_coincodex(coin_id, start, end),
        "extract": (api_result) => api_result ? Object.values(api_result)[0] : null,
        "parse": get_historic_object_coincodex,
        "proxy": true
    },
    "coindesk": {
        "coin_id": (rd) => rd.currencysymbol, // historical fallthrough — preserved from original
        "payload": (coin_id, start, end) => get_payload_historic_coindesk(coin_id, start, end),
        "extract": (api_result) => api_result?.Data,
        "parse": get_historic_object_coindesk,
        "proxy": false
    },
    "coinmarketcap": {
        "coin_id": (rd) => rd.cmcid,
        "payload": (coin_id, start, end) => get_payload_historic_coinmarketcap(coin_id, start, end),
        "extract": (api_result) => Object.values(api_result?.data || {})[0]?.quotes,
        "parse": get_historic_object_coinmarketcap,
        "proxy": true
    },
    "coingecko": {
        "coin_id": (rd) => rd.payment,
        "payload": (coin_id, start, end, rd) => get_payload_historic_coingecko(coin_id, start, end, rd.token_contract),
        "extract": (api_result) => api_result?.prices,
        "parse": get_historic_object_coingecko,
        "proxy": false
    },
    "coinpaprika": {
        "coin_id": (rd) => rd.currencysymbol + "-" + rd.payment,
        "payload": (coin_id, start, end) => get_payload_historic_coinpaprika(coin_id, start, end),
        "extract": (api_result) => api_result,
        "parse": get_historic_object_coinpaprika,
        "proxy": true
    }
};

// Fetches and processes historical cryptocurrency prices with multi-API fallback support
function fetch_crypto_rates(rd, rdo, fiat_api, api_list, api, currency_rate, usd_rate, currency_symbol) {
    glob_let.api_attempt[api_list][api] = true;
    const cfg = HISTORIC_CRYPTO_API[api] || HISTORIC_CRYPTO_API["coinpaprika"], // default to coinpaprika shape
        latest_input = rd.latestinput,
        first_input = rd.firstinput,
        coin_id = cfg.coin_id(rd),
        start_time_sec = Math.floor(parseInt(first_input) / 1000),
        end_time_sec = Math.floor(parseInt(latest_input) / 1000),
        search = cfg.payload(coin_id, start_time_sec, end_time_sec, rd),
        next_or_fail = () => {
            const next_historic = try_next_api(api_list, api);
            if (next_historic) {
                fetch_crypto_rates(rd, rdo, fiat_api, api_list, next_historic, currency_rate, usd_rate, currency_symbol);
                return;
            }
            fail_dialogs(api, {
                "error": "error retrieving historical price data"
            });
            finalize_request_state(rdo);
        };
    if (!coin_id) {
        next_or_fail();
        return;
    }
    api_proxy({
        "api": api,
        "search": search,
        "cachetime": 86400,
        "cachefolder": "1d",
        "proxy": cfg.proxy,
        "params": {
            "method": "GET"
        }
    }).done(function(e) {
        const api_result = br_result(e).result,
            data = cfg.extract(api_result);
        if (data && !data.error) {
            const request_list = rdo.thislist,
                transaction_items = request_list.find(".transactionlist li"),
                transaction_reverse = transaction_items.length > 1 ? transaction_items.get().reverse() : transaction_items,
                total_amount = rd.amount,
                set_confirmations = rd.set_confirmations || 1, // Default to 1
                historic_usd_value = (total_amount / currency_rate) * usd_rate,
                pct_margin = 0.97,
                abs_slack_usd = 0.10,
                min_accept_usd = Math.max(0, Math.min(historic_usd_value * pct_margin, historic_usd_value - abs_slack_usd)); // lowest USD accepted as paid: within 3% or 10¢, whichever is looser, never below 0
            let transaction_counter = 0,
                confirmations = 0,
                paymenttimestamp,
                txhash,
                receivedamount = 0,
                received_usd = 0,
                confirmed = false,
                status = "pending",
                pending = rd.pending,
                used_fallback = false,
                all_confirmed = true,
                historic_map = {};
            $(transaction_reverse).each(function(i) {
                transaction_counter++;
                const current_transaction = $(this),
                    transaction_data = current_transaction.data(),
                    transaction_timestamp = transaction_data.transactiontime,
                    transaction_value = transaction_data.ccval,
                    values = {
                        "fiatapisrc": fiat_api,
                        "apisrc": api,
                        "lcrate": currency_rate,
                        "usdrate": usd_rate,
                        "lcsymbol": currency_symbol,
                        "fetched": false
                    },
                    historic_object = match_price_timestamps(api, values, data, transaction_timestamp),
                    historic_price = historic_object.price,
                    conf_correct = transaction_data.instant_lock ? 0 : set_confirmations; // correction if dash instant_lock
                current_transaction.data("historic", historic_object);
                if (!historic_object.fetched) used_fallback = true;
                historic_map[transaction_data.txhash] = historic_object;
                confirmations = transaction_data.confirmations, // check confirmations
                    paymenttimestamp = transaction_timestamp,
                    txhash = transaction_data.txhash;
                receivedamount += parseFloat(transaction_value) || 0; // sum of outputs CC
                all_confirmed = all_confirmed && (confirmations >= conf_correct || rd.no_conf === true || transaction_data.setconfirmations === false); // check all confirmations + whitelist for currencies unable to fetch confirmations
                let current_usd_sum = received_usd += parseFloat(historic_price * transaction_value) || 0;
                if (current_usd_sum >= min_accept_usd) {
                    current_transaction.prevAll().remove();
                    // historic_object.fetched === false is a stale fallback price (no data point after the tx timestamp):
                    // let it accumulate toward the amount for display, but never confirm on it — the next scan re-fetches. See DECISIONS.md.
                    confirmed = Boolean(historic_object.fetched && all_confirmed);
                    return false;
                }
            });
            if (transaction_counter) {
                update_transaction_count(rdo.statuspanel, transaction_counter);
            }
            const conf_bar = transaction_items.find(".confbar");
            if (conf_bar.length) {
                conf_bar.each(function(i) {
                    animate_confbar($(this), i);
                });
            };
            if (received_usd) {
                const requestid = rd.requestid;
                if (historic_usd_value > 0 && received_usd >= min_accept_usd) { // check total incoming amount // minus 3% dollar for volatility compensation
                    if (confirmed === false) { // check confirmations outside the loop
                        status = "pending",
                            pending = transaction_counter === 1 && txhash ? "polling" : pending; // switch to tx polling if there's only one transaction and txhash is known
                    } else {
                        status = "paid",
                            pending = "no";
                    }
                } else {
                    status = "insufficient",
                        pending = "scanning";
                }
                update_request({
                    requestid,
                    status,
                    receivedamount,
                    "fiatvalue": (received_usd / usd_rate) * currency_rate,
                    paymenttimestamp,
                    txhash,
                    confirmations,
                    pending,
                    "lightning": rd.lightning
                }, false);
                if (pending !== "no" && !used_fallback) {
                    br_set_session("historic_" + requestid, rd.historic_key); // 'cache' historic data
                    br_set_session("historic_tx_" + requestid, historic_map, true);
                }
                finalize_request_state(rdo);
                return;
            }
        }
        next_or_fail();
    }).fail(historic_fail_chain({
        api_list,
        "current_api": api,
        "retry_self": () => fetch_crypto_rates(rd, rdo, fiat_api, api_list, api, currency_rate, usd_rate, currency_symbol),
        "retry_with_next": (next_api) => fetch_crypto_rates(rd, rdo, fiat_api, api_list, next_api, currency_rate, usd_rate, currency_symbol),
        "fail_label": api,
        rdo
    }))
}

// Builds CoinCodex API request URL for historical price data
function get_payload_historic_coincodex(cid, start_time, end_time) {
    const coin_id = cid === "xno" ? "nano" : cid, // coincodex still uses old NANO ticker
        start_date = cx_date(start_time - 86400),
        end_date = cx_date(end_time + 86400),
        time_query = start_date + "/" + end_date;
    return "get_coin_history/" + coin_id + "/" + time_query + "/" + 1000;
}

// Builds Coindesk API request URL for historical price data
function get_payload_historic_coindesk(coin_id, start_time, end_time) {
    const coin_upper = coin_id === "xno" ? "NANO" : coin_id.toUpperCase(), // coindesk still uses old NANO ticker
        interval = get_historical_interval(start_time, end_time),
        scale = (interval.indexOf("m") > -1) ? "minutes" : "hours",
        integerval = Number(interval.slice(0, -1)),
        limit = Math.floor(2000 / integerval);
    return "index/cc/v1/historical/" + scale + "?market=cadli&instrument=" + coin_upper + "-USD&limit=" + limit + "&aggregate=" + integerval + "&fill=true&to_ts=" + historic_end_sec(end_time);
}

// Padded end timestamp (sec) for historic queries, capped at now in 5-minute buckets
function historic_end_sec(end_time) {
    return Math.min(end_time + 36000, Math.floor(now_utc() / 300000) * 300);
}

// Builds Coinmarketcap API request URL for historical price data
function get_payload_historic_coinmarketcap(coin_id, start_time, end_time) {
    const timestamp_start = start_time - 36000,
        interval = get_historical_interval(start_time, end_time);
    return "v3/cryptocurrency/quotes/historical?id=" + coin_id + "&time_start=" + timestamp_start + "&time_end=" + historic_end_sec(end_time) + "&interval=" + interval;
}

// Builds CoinGecko API request URL for historical price data
function get_payload_historic_coingecko(coin_id, start_time, end_time, erc20_contract) {
    const time_range = Math.abs(end_time - start_time),
        adjusted_start_time = time_range < 3600 ? 5200 : 3600; // compensation for minimum range
    if (erc20_contract) {
        return "coins/ethereum/contract/" + erc20_contract + "/market_chart/range?vs_currency=usd&from=" + (start_time - adjusted_start_time) + "&to=" + (end_time + 3600); // expand range with one hour for error margin
    }
    return "coins/" + coin_id + "/market_chart/range?vs_currency=usd&from=" + (start_time - adjusted_start_time) + "&to=" + (end_time + 3600); // expand range with one hour for error margin
}

// Builds CoinPaprika API request URL with dynamic time intervals
function get_payload_historic_coinpaprika(coin_id, start_time, end_time) {
    const timestamp_start = start_time - 36000,
        interval = get_historical_interval(start_time, end_time);
    return coin_id + "/historical?start=" + timestamp_start + "&end=" + historic_end_sec(end_time) + "&interval=" + interval;
}

// Return interval for coinpaprika and coinmarketcap parameters
function get_historical_interval(start_time, end_time) {
    const timestamp_start = start_time - 36000,
        timestamp_end = end_time + 36000, // add ten hours flex both ways otherwise api can return empty result
        time_span = timestamp_end - timestamp_start,
        // api limit = 1000 rows (default)
        // 3day = 259200 = max 864 rows (5 min interval)
        // 6day = 518400 = max 864 rows (10 min interval)
        // 9day = 777600 = max 864 rows (15 min interval)
        // 18day = 1555200 = max 864 rows (30 min interval)
        // 27day = 2332800 = max 864 rows (45 min interval)
        // 35day = 3024000 = max 864 rows (1 hour interval)
        // 72day = 6220800 = max 864 rows (2 hour interval) (max 2 months)
        interval = time_span < 259200 ? "5m" :
        time_span < 518400 ? "10m" :
        time_span < 777600 ? "15m" :
        time_span < 1555200 ? "30m" :
        time_span < 2332800 ? "45m" :
        time_span < 3024000 ? "1h" : "2h";
    return interval;
}

// Formats Unix timestamp to YYYY-MM-DD for CoinCodex API
function cx_date(timestamp) {
    return new Date(timestamp * 1000).toISOString().split("T")[0];
}

// Matches transaction timestamps with closest historical price data point
function match_price_timestamps(api, values, price_array, transaction_timestamp) {
    const parse_item = (HISTORIC_CRYPTO_API[api] || HISTORIC_CRYPTO_API["coinpaprika"]).parse;
    for (let i = 0; i < price_array.length; i++) {
        const historic_object = parse_item(price_array[i]);
        if (historic_object && historic_object.timestamp + 60000 > transaction_timestamp) { // 1 minute compensation margin
            values.timestamp = historic_object.timestamp;
            values.price = historic_object.price;
            values.fetched = true;
            return values;
        }
    }
    // If no matching timestamp get latest
    const last_item = price_array[price_array.length - 1],
        last_historic_object = parse_item(last_item);
    if (last_historic_object) {
        values.timestamp = last_historic_object.timestamp;
        values.price = last_historic_object.price;
        values.fetched = false;
    }
    return values;
}

// Extracts timestamp and price from CoinCodex API response format
function get_historic_object_coincodex(value) {
    if (value) {
        return {
            "timestamp": value[0] * 1000,
            "price": value[1]
        };
    }
    return false;
}

// Extracts timestamp and price from Coindek API response format
function get_historic_object_coindesk(value) {
    if (value) {
        const first_ts = value.FIRST_MESSAGE_TIMESTAMP,
            first_price = value.FIRST_MESSAGE_VALUE;
        if (first_ts && first_price) {
            const ts = Math.floor((first_ts + value.LAST_MESSAGE_TIMESTAMP) / 2),
                tsfb = ts || first_ts,
                timestamp = normalize_timestamp(tsfb),
                p = (first_price + value.LAST_MESSAGE_VALUE) / 2,
                price = p || first_price;
            return {
                timestamp,
                price
            };
        }
    }
    return false;
}

// Extracts timestamp and price from Coinmarketcap API response format
function get_historic_object_coinmarketcap(value) {
    if (value) {
        const item = value?.quote?.USD;
        if (item) {
            return {
                "timestamp": to_ts(item.timestamp),
                "price": item.price
            };
        }
    }
    return false;
}

// Extracts timestamp and price from CoinGecko API response format
function get_historic_object_coingecko(value) {
    if (value) {
        return {
            "timestamp": value[0],
            "price": value[1]
        };
    }
    return false;
}

// Extracts timestamp and price from CoinPaprika API response format
function get_historic_object_coinpaprika(value) {
    if (value && value.timestamp) {
        return {
            "timestamp": to_ts(value.timestamp),
            "price": value.price
        };
    }
    return false;
}

// ** Utility Functions: **

// Checks if any requests are currently being scanned and prevents concurrent scans
function is_scanning() {
    const scanning = $("#requestlist li.rqli.scan").length > 0;
    if (scanning) {
        if (glob_let.block_scan > 9) {
            clearscan();
        }
        glob_let.block_scan += 1;
        play_audio("funk");
    }
    return scanning;
}

// Removes scanning status from all request elements and resets scan counter
function clearscan() {
    $("#requestlist .rqli").removeClass("scan"); // prevent triggerblock
    glob_let.block_scan = 0;
}

// Retrieves API configuration for specified payment method
function check_api(payment) {
    const api_data = cs_node(payment, "apis", true);
    if (api_data) {
        return {
            "api": q_obj(api_data, "selected.api") === true,
            "data": api_data.selected
        };
    }
    return {
        "api": false,
        "data": false
    };
}

// Formats and normalizes request data for transaction processing
function tx_data(rd) {
    const requestid = rd.requestid,
        thislist = $("#" + CSS.escape(requestid)),
        request_date = rd.requesttype === "incoming" ? rd.timestamp : rd.requestdate,
        request_timestamp = request_date - 30000, // 30 seconds compensation for unexpected results
        get_confirmations = rd.set_confirmations,
        setconfirmations = get_confirmations ? parseInt(get_confirmations) : 1,
        canceled = rd.status === "canceled",
        pending = canceled ? "scanning" : rd.pending,
        statuspanel = thislist.find(".pmetastatus"),
        transactionlist = thislist.find("ul.transactionlist");
    return {
        requestid,
        thislist,
        request_timestamp,
        setconfirmations,
        canceled,
        pending,
        statuspanel,
        transactionlist,
        "source": "requests",
        "cachetime": 25
    };
}