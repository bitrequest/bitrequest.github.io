// ** Core WebSocket Initialization & Management: **

// Reconnects if websocket got lost in background
function foreground_reconnect(saved_bg_time) {
    if (!request) return;
    const bg_time = now_utc() - saved_bg_time;
    if (bg_time > 3000) {
        const api_data = q_obj(helper, "api_info.data");
        if (api_data) {
            const wallet_address = request.address;
            if (wallet_address) {
                set_dialog_timeout();
                force_close_socket().then(() => {
                    init_socket(api_data, wallet_address, true, true);
                    setTimeout(() => { // wait 1s to re-open connections
                        glob_let.in_background = false;
                    }, 1000);
                });
                return;
            }
        }
        socket_info();
        force_close_socket();
        return;
    }
    clearTimeout(glob_let.background_timeout);
    glob_let.background_timeout = 0;
}

// ============================================================
// Socket dispatch — per-coin handlers, registered in SOCKET_HANDLERS below.
// To add a coin: write a pick_<coin>_socket function and add it to the table.
// Each handler receives (socket_node, wallet_address, retry) and selects the
// concrete websocket/polling routine. Order of branches must match the
// original if/else cascade — verified by code review, not by tests.
// ============================================================

// Common node-name lookup for BTC-family coins (BTC, LTC, DOGE, BCH).
// Returns the matching handler, or undefined to let the caller fall back.
const BTC_FAMILY_BY_NODE = {
    "blockcypher wss": blockcypher_websocket,
    "blockcypher ws": blockcypherws,
};

// For BTC/LTC/DOGE/BCH: mempool.space or "default=false" → mempoolspace.
function pick_mempoolspace_first(socket_node, wallet_address) {
    if (socket_node.electrum) {
        electrum_bch_socket(socket_node, wallet_address);
        return true;
    }
    const node_name = socket_node.name;
    if (node_name === "mempool.space websocket" || socket_node.default === false) {
        mempoolspace_btc_socket(socket_node, wallet_address);
        return true;
    }
    return false;
}

function pick_bitcoin_socket(socket_node, wallet_address, retry) {
    if (wallet_address === "lnurl") {
        // lightning only — fall through to lnd block below
    } else {
        const node_name = socket_node.name;
        if (!pick_mempoolspace_first(socket_node, wallet_address)) {
            const fn = BTC_FAMILY_BY_NODE[node_name];
            if (fn) {
                fn(socket_node, wallet_address);
            } else if (node_name === "blockchain.info websocket") {
                blockchain_btc_socket(socket_node, wallet_address);
            } else {
                sochain_socket(socket_node, wallet_address, "BTC");
            }
        }
    }
    if (helper.lnd_status && !retry) {
        lightning_socket(helper.lnd);
    }
}

function pick_btc_family_socket(socket_node, wallet_address, sochain_label, default_fn) {
    if (pick_mempoolspace_first(socket_node, wallet_address)) return;
    const node_name = socket_node.name,
        fn = BTC_FAMILY_BY_NODE[node_name];
    if (fn) {
        fn(socket_node, wallet_address);
        return;
    }
    if (node_name === "sochain api") {
        sochain_socket(socket_node, wallet_address, sochain_label);
        return;
    }
    default_fn(socket_node, wallet_address);
}

function pick_litecoin_socket(socket_node, wallet_address) {
    pick_btc_family_socket(socket_node, wallet_address, "LTC", blockcypher_websocket);
}

function pick_dogecoin_socket(socket_node, wallet_address) {
    pick_btc_family_socket(socket_node, wallet_address, "DOGE", blockcypher_websocket);
}

function pick_dash_socket(socket_node, wallet_address) {
    const node_name = socket_node.name;
    if (node_name === "insight websocket") {
        insight_dash_socket(socket_node, wallet_address);
        return;
    }
    if (node_name === "dash.org") {
        start_address_monitor(5000);
        return;
    }
    const fn = BTC_FAMILY_BY_NODE[node_name];
    if (fn) fn(socket_node, wallet_address);
    // else: no default, original code returned silently
}

function pick_bch_socket(socket_node, wallet_address) {
    if (socket_node.electrum) {
        electrum_bch_socket(socket_node, wallet_address);
        return;
    }
    if (socket_node.name === "bchexplorer.cash" || socket_node.default === false) {
        mempool_bch_socket(socket_node, wallet_address);
        return;
    }
    // original code routes "blockchain.info websocket" AND the fallback to the same fn
    blockchain_bch_socket(socket_node, wallet_address);
}

function pick_ethereum_socket(socket_node, wallet_address, retry) {
    init_fetch_l2_contracts({ // route to fetch contracts
        "currency": request.payment,
        "name": "init_eth_sockets",
        "params": {
            "payment_type": request.payment,
            socket_node,
            wallet_address,
            retry
        }
    });
}

// Top-level table: payment_type → handler.
// Handlers receive (socket_node, wallet_address, retry).
const SOCKET_HANDLERS = {
    "monero": (sn, addr, retry) => init_xmr_polling(null, retry),
    "ethereum": pick_ethereum_socket,
    "bitcoin": pick_bitcoin_socket,
    "litecoin": pick_litecoin_socket,
    "dogecoin": pick_dogecoin_socket,
    "dash": pick_dash_socket,
    "bitcoin-cash": pick_bch_socket,
    "nano": (sn, addr) => nano_socket(sn, addr),
    "nimiq": () => start_address_monitor(5000),
    "kaspa": kaspa_socket
};

// Establishes WebSocket connections for cryptocurrency payment monitoring
// based on payment type and node configuration. Dispatches via SOCKET_HANDLERS.
function init_socket(socket_node, wallet_address, retry, foreground) {
    if (glob_const.offline || !wallet_address) {
        br_offline();
        return;
    }
    glob_let.rpc_attempts = {};
    prevent_screen_sleep();
    const payment_type = request.payment;
    if (!socket_node || foreground) {
        force_poll(payment_type, foreground);
        return;
    }
    const node_name = socket_node.name;
    if (node_name === "poll_fallback") {
        start_address_monitor(null, null, true);
        return;
    }
    glob_let.socket_attempt[sha_sub(socket_node.url || node_name, 15)] = true;

    // erc20 is a cross-cutting flag, not a payment key: an ERC20 token's
    // payment_type isn't "ethereum", so the flag must override the table lookup
    // and route it to the ethereum socket. That precedence is the one piece of
    // ordering here that does real work; everything else is a plain table lookup
    // (monero included — SOCKET_HANDLERS.monero is reached via the fallback).
    const handler = (payment_type === "ethereum" || request.erc20) ?
        SOCKET_HANDLERS.ethereum :
        SOCKET_HANDLERS[payment_type];
    if (handler) handler(socket_node, wallet_address, retry);
}

// Use polling only, no websockets
function force_poll(payment_type, foreground) {
    if (payment_type === "monero") {
        init_xmr_polling(null, foreground);
        return;
    }
    start_address_monitor(null, null, foreground);
    if (helper.lnd_status) {
        lightning_socket(helper.lnd, true);
    }
}

// Updates UI elements to reflect WebSocket connection status and handles L1/L2 state transitions
function socket_info(socket_node, is_connected, is_polling) {
    if (!is_openrequest()) return;
    const payment_address = $("#paymentaddress");
    if (!socket_node) {
        payment_address.removeClass("live");
        glob_const.paymentpopup.removeClass("live");
        notify(tl("websocketoffline"), 500000, "yes");
        return;
    }
    if (socket_node.network) {
        initialize_network_status(socket_node, is_connected);
        return;
    }
    let node_url = socket_node.url;
    const node_name = socket_node.name,
        custom = socket_node.custom;
    if (custom && (node_name === "alchemy" || node_name === "infura")) {
        node_url = strip_key_from_url(node_url);
    }
    const node_identifier = node_name || node_url,
        status_icon = is_connected ? " <span class='pulse'></span>" : " <span class='icon-wifi-off'></span>",
        connection_type = is_polling ? "polling" : "websocket",
        status_text = connection_type + ": " + escape_html(node_identifier) + status_icon;
    $("#current_socket").html(status_text);
    if (is_connected) {
        console.log("Connected: " + node_identifier);
        if (helper) {
            helper.l1_status = true;
        }
        payment_address.addClass("live");
        glob_const.paymentpopup.addClass("live");
        glob_const.paymentdialogbox.removeClass("switching");
        closenotify();
        return;
    }
    if (glob_const.paymentdialogbox.hasClass("switching")) return; // prevents offline modus when switching addresses
    if (glob_const.paymentdialogbox.hasClass("transacting")) return;
    payment_address.removeClass("live");
    if (helper) {
        helper.l1_status = false;
        if (helper.l2_status === false) {
            br_offline();
            notify(tl("websocketoffline"), 500000, "yes");
        }
    }
}

// Terminates specific or all active WebSocket connections and cleans up socket registry
function close_socket(socket_id) {
    const close_promises = [];
    if (socket_id) { // close this socket
        if (glob_let.sockets[socket_id]) {
            const promise = new Promise((resolve) => {
                const socket = glob_let.sockets[socket_id];
                // If already closed or closing, resolve immediately
                if (socket.readyState === WebSocket.CLOSED ||
                    socket.readyState === WebSocket.CLOSING) {
                    resolve();
                } else {
                    socket.onclose = () => resolve();
                    socket.close();
                }
            });
            close_promises.push(promise);
            delete glob_let.sockets[socket_id];
        }
    } else { // close all sockets
        $.each(glob_let.sockets, function(key, socket) {
            if (socket) {
                const promise = new Promise((resolve) => {
                    if (socket.readyState === WebSocket.CLOSED ||
                        socket.readyState === WebSocket.CLOSING) {
                        resolve();
                    } else {
                        socket.onclose = () => resolve();
                        socket.close();
                    }
                });
                close_promises.push(promise);
            }
        });
        glob_let.sockets = {};
    }
    if (glob_let.pinging[socket_id]) { // remove pinging globals
        clearInterval(glob_let.pinging[socket_id]);
        delete glob_let.pinging[socket_id];
    }
    return Promise.all(close_promises);
}

// Forces WebSocket connection closure
function force_close_socket(socket_id) {
    stop_monitors(socket_id);
    return close_socket(socket_id); // Return the promise
}

// Manages WebSocket failures by attempting reconnection through fallback nodes with L1/L2 network handling
function handle_socket_fails(socket_node, wallet_address, socket_id, is_layer2) {
    if (is_openrequest()) { // only when request is visible
        if (request) {
            const ccsymbol = request.currencysymbol;
            if (ccsymbol) {
                if (ccsymbol === "bch" && glob_const.paymentdialogbox.hasClass("transacting")) { // temp fix for bch socket
                    return;
                }
            }
        }
        const ws_id = socket_id || wallet_address;
        force_close_socket(ws_id).then(() => {
            const fallback_node = try_next_socket(socket_node, is_layer2);
            if (fallback_node) {
                if (is_layer2) {
                    const token_contracts = fetch_localstorage_contracts(request.payment);
                    if (token_contracts && socket_id) {
                        stop_monitors(socket_id);
                        setup_layer2_monitoring(is_layer2, fallback_node, wallet_address, token_contracts.contracts, true);
                    }
                    return;
                }
                init_socket(fallback_node, wallet_address, true);
                return;
            }
            if (is_layer2) {
                // No poll fallback for L2
            } else {
                const coin_config = get_coinsettings(request.payment),
                    has_poll_fallback = q_obj(coin_config, "websockets.poll_fallback");
                if (has_poll_fallback) {
                    init_socket({
                        "name": "poll_fallback",
                        "display": false
                    }, wallet_address, true);
                    return;
                }
            }
            socket_info(socket_node, false);
            console.error("Socket error:", "unable to connect to " + socket_node.name);
        });
    }
}

// Updates connection state and resets WebSocket timer on connection closure
// Only reached for closes we did not initiate (close_socket replaces onclose),
// so treat it like a failure and try the next node / poll fallback.
function handle_socket_close(socket_node, socket_id, wallet_address, is_layer2) {
    console.log("Disconnected from " + socket_node.url);
    if (is_openrequest()) {
        handle_socket_fails(socket_node, wallet_address || socket_id, wallet_address ? socket_id : undefined, is_layer2);
        return;
    }
    close_socket(socket_id).then(() => {
        socket_info(socket_node, false);
    });
}

// Selects next available WebSocket endpoint from configuration with overflow protection and duplicate attempt prevention
function try_next_socket(current_node, is_layer2) {
    if (!current_node) return false;
    if (over_budget_request("socket")) return false; // prevent overflow
    const current_url = current_node.url,
        socket_config = is_layer2 ? q_obj(get_coinsettings(request.payment), "layer2.options." + current_node.network + ".websockets") : helper.socket_list,
        available_nodes = socket_config.options ? socket_config.apis.concat(socket_config.options) : socket_config.apis;
    if (!available_nodes.length) return false;
    let current_index;
    $.each(available_nodes, function(i, node) {
        if (node.url == current_url) {
            current_index = i;
        }
    });
    if (current_index > -1) {
        const next_node = available_nodes[current_index + 1],
            fallback_node = next_node || available_nodes[0],
            socket_id = fallback_node.url || fallback_node.name,
            network_prefix = is_layer2 || "";
        if (glob_let.socket_attempt[sha_sub(socket_id + network_prefix, 15)] === true) {
            return false
        }
        return fallback_node;
    }
}

// Wraps the shared subscribe/ping/close/error skeleton around per-API logic.
function build_socket(socket_node, wallet_address, opts) {
    if (glob_let.sockets[wallet_address]) return;
    const socket = glob_let.sockets[wallet_address] = new WebSocket(opts.endpoint),
        subscribe_payload = JSON.stringify(opts.subscribe),
        ping_payload = opts.ping ? JSON.stringify(opts.ping) : subscribe_payload,
        ping_interval = opts.ping_interval || 55000;
    socket.onopen = function(e) {
        socket_info(socket_node, true);
        socket.send(subscribe_payload);
        set_ping(wallet_address, function() {
            socket.send(ping_payload);
            poll_animate();
        }, ping_interval);
    };
    socket.onmessage = function(e) {
        try {
            const tx_details = opts.on_message(JSON.parse(e.data));
            if (tx_details && tx_details.ccval > 0) {
                force_close_socket().then(() => {
                    start_transaction_monitor(tx_details);
                });
            }
        } catch (error) {
            console.error("Error parsing WebSocket message:", error);
        }
    };
    socket.onclose = function(e) {
        handle_socket_close(socket_node, wallet_address);
    };
    socket.onerror = function(e) {
        console.error("Socket error:", socket_node.url);
    };
}

// ** Lightning Network & NFC Handling: **

// Establishes WebSocket connection to Lightning Network node for real-time payment monitoring
function lightning_socket(lnd, foreground) {
    glob_let.lnd_confirm = false;
    const proxy_data = lnurl_deform(lnd.proxy_host),
        proxy_url = proxy_data.url,
        proxy_key = lnd.pw || proxy_data.k,
        payment_id = lnd.pid,
        node_id = lnd.nid,
        invoice_mode = lnd.imp;
    if (glob_let.sockets[payment_id]) {
        return;
    }
    if (foreground) { // use polling instead of websocket
        poll_lightning_status(proxy_url, proxy_key, payment_id, node_id, invoice_mode)
        return;
    }
    const socket = glob_let.sockets[payment_id] = new WebSocket(glob_const.ln_socket);
    socket.onopen = function(e) {
        console.log("Connected: " + glob_const.ln_socket);
        glob_const.paymentpopup.addClass("live");
        const ping_msg = JSON.stringify({
            "id": payment_id
        });
        socket.send(ping_msg);
        set_ping(payment_id, function() {
            socket.send(ping_msg);
            poll_animate();
        }, 55000);
    };
    socket.onmessage = function(e) {
        try {
            const socket_data = JSON.parse(e.data);
            if (socket_data.pid === payment_id) {
                if (socket_data.status === "pending" && socket_data.bolt11) {
                    stop_monitors(payment_id);
                    set_dialog_timeout();
                    close_socket(payment_id);
                    update_boltcard(false);
                    lnd_poll_invoice(proxy_url, proxy_key, invoice_mode, socket_data, payment_id, node_id);
                    set_ping(socket_data.hash, function() {
                        lnd_poll_invoice(proxy_url, proxy_key, invoice_mode, socket_data, payment_id, node_id);
                    }, 5000);
                }
                if (socket_data.status === "confirm" && !glob_let.lnd_confirm) {
                    glob_let.lnd_confirm = true;
                    glob_const.paymentdialogbox.addClass("accept_lnd");
                    notify(tl("acceptthepayment"), 500000);
                    vibrate();
                    play_audio("blip");
                    set_dialog_timeout();
                }
                if (socket_data.status === "generate") {
                    notify(tl("requestinginvoice"), 500000);
                    crawl();
                }
                return;
            }
        } catch (error) {
            console.error("Error parsing WebSocket message:", error);
        }
    };
    socket.onclose = function(e) {
        console.log("Disconnected");
        const unexpected = glob_let.sockets[payment_id] === socket; // deliberate closes delete this first
        delete glob_let.sockets[payment_id];
        if (unexpected && is_openrequest()) {
            poll_lightning_status(proxy_url, proxy_key, payment_id, node_id, invoice_mode);
            return;
        }
        close_socket(payment_id);
    };
    socket.onerror = function(e) {
        console.error("Lightning socket error"); // onclose always follows and handles the fallback
    };
    process_nfc_payment(proxy_url, proxy_key, payment_id, node_id, invoice_mode);
}

// Poll lightning status instead of using websocket
function poll_lightning_status(proxy_url, proxy_key, payment_id, node_id, invoice_mode) {
    glob_let.lnd_confirm = false;
    glob_const.paymentpopup.addClass("live");
    update_boltcard(false);
    lnd_poll_data(proxy_url, proxy_key, payment_id, node_id, invoice_mode);
    set_ping(payment_id, function() {
        lnd_poll_data(proxy_url, proxy_key, payment_id, node_id, invoice_mode);
    }, 5000);
}

// Processes NFC tap events for Lightning Network card payments with LNURL-withdraw protocol
async function process_nfc_payment(proxy_host, proxy_key, payment_id, node_id, invoice_mode) {
    if (!glob_const.ndef) return;
    glob_let.ndef_processing = false;
    try {
        setup_nfc_controller();
        await glob_const.ndef.scan({
            "signal": glob_let.ctrl.signal
        });
        glob_const.ndef.onreading = event => {
            if ((now_utc() - 6000) < glob_let.ndef_timer) { // prevent too many taps
                play_audio("funk");
                notify(tl("ndeftablimit"), 6000);
                return;
            }
            glob_let.ndef_timer = now_utc();
            closenotify();
            const card_data = event.message?.records?.[0]?.data,
                lnurl_withdraw = card_data && utf8_decoder.decode(card_data);
            if (!lnurl_withdraw) {
                notify("lnurlw not found", 5000);
                return;
            }
            const url_parts = lnurl_withdraw.split("urlw://"),
                is_valid_lnurlw = lnurl_withdraw.includes("p=") && lnurl_withdraw.includes("c=") && url_parts[0] == "ln";
            if (!is_valid_lnurlw) {
                notify("invalid lnurlw", 5000);
                return;
            }
            const amount_rel = $("#open_wallet").attr("data-rel"),
                crypto_amount = amount_rel.length ? parseFloat(amount_rel) : 0,
                milli_sats = (crypto_amount * glob_const.msats_per_btc).toFixed(0);
            if (crypto_amount <= 0) {
                play_audio("funk");
                notify(tl("enteramount"), 5000);
                return;
            }
            if (glob_let.ndef_processing) {
                play_audio("funk");
                console.error("error", "already processing");
                return;
            }
            play_audio("blip");
            notify("Processing...", 50000);
            glob_const.paymentdialogbox.addClass("accept_lnd");
            set_dialog_timeout();
            const lnurl_endpoint = "https://" + url_parts[1];
            glob_let.ndef_processing = true;
            api_proxy({
                "api_url": lnurl_endpoint,
                "params": {
                    "method": "GET",
                    "cache": false
                }
            }, proxy_host).done(function(e) {
                const api_response = br_result(e).result;
                if (!api_response) { // catch lightning node connection failure
                    play_audio("funk");
                    notify(tl("unabletoconnectln"), 5000);
                    glob_const.paymentdialogbox.removeClass("accept_lnd");
                    glob_let.ndef_processing = false;
                    return;
                }
                if (api_response.status === "ERROR") {
                    play_audio("funk");
                    const error_message = api_response.reason;
                    notify(escape_html(error_message), 5000);
                    glob_const.paymentdialogbox.removeClass("accept_lnd");
                    glob_let.ndef_processing = false;
                    return;
                }
                if (api_response.error) {
                    play_audio("funk");
                    fail_dialogs(null, {
                        "error": api_response.error
                    });
                    glob_const.paymentdialogbox.removeClass("accept_lnd");
                    closenotify();
                    glob_let.ndef_processing = false;
                    return;
                }
                if (milli_sats > api_response.maxWithdrawable) {
                    play_audio("funk");
                    notify(tl("cardmax"), 5000);
                    glob_const.paymentdialogbox.removeClass("accept_lnd");
                    glob_let.ndef_processing = false;
                    return;
                }
                if (milli_sats < api_response.minWithdrawable) {
                    play_audio("funk");
                    notify(tl("minamount", {
                        "min": api_response.minWithdrawable
                    }), 5000);
                    glob_const.paymentdialogbox.removeClass("accept_lnd");
                    glob_let.ndef_processing = false;
                    return;
                }
                const callback_url = api_response.callback,
                    auth_key = api_response.k1;
                if (!callback_url || !auth_key) {
                    glob_let.ndef_processing = false;
                    return;
                }
                const memo_text = $("#paymentdialog input#requesttitle").val(),
                    final_memo = (memo_text && memo_text.length > 1) ? memo_text + " (Boltcard)" :
                    (api_response.defaultDescription) ? api_response.defaultDescription : "bitrequest " + payment_id + " (Boltcard)",
                    invoice_data = {
                        "imp": invoice_mode,
                        "fn": "ln-create-invoice",
                        "amount": milli_sats,
                        "memo": final_memo,
                        "id": payment_id,
                        "nid": node_id,
                        "expiry": 60,
                        "boltcard": true,
                        "b11": true,
                        "x-api": proxy_key
                    };
                ln_api(proxy_host, invoice_data).done(function(invoice_result) {
                    const bolt11 = invoice_result.bolt11;
                    if (!bolt11) {
                        show_nfc_error("failed to create invoice");
                        return;
                    }
                    glob_const.paymentdialogbox.addClass("transacting blockd").attr("data-status", "pending");
                    $("#paymentdialogbox .brstatuspanel #confnumber").text("1");
                    notify("Monitoring...", 50000);
                    const url_separator = callback_url.includes("?") ? "&" : "?",
                        final_url = callback_url + url_separator + "k1=" + auth_key + "&pr=" + bolt11;
                    api_proxy({
                        "proxy": false,
                        "api_url": final_url,
                        "params": {
                            "method": "GET",
                            "cache": false,
                            "timeout": 15000
                        }
                    }, proxy_host).done(function(e) {
                        const callback_response = br_result(e).result;
                        if (callback_response?.status === "ERROR") {
                            stop_monitors(invoice_result.hash);
                            show_nfc_error(callback_response.reason || "card payment failed");
                            return;
                        }
                        monitor_nfc_invoice(proxy_host, proxy_key, invoice_mode, invoice_result, payment_id, node_id);
                    }).fail(function() {
                        monitor_nfc_invoice(proxy_host, proxy_key, invoice_mode, invoice_result, payment_id, node_id);
                    });
                }).fail(function(xhr, stat, err) {
                    handle_nfc_api_error(xhr, stat, err);
                });
            }).fail(function(xhr, stat, err) {
                handle_nfc_api_error(xhr, stat, err);
            });
        }
    } catch (error) {
        notify(error, 5000);
    }
}

// Follows a Boltcard invoice that the card service accepted or may still pay
function monitor_nfc_invoice(proxy_host, proxy_key, invoice_mode, invoice_result, payment_id, node_id) {
    if (helper?.lnd?.pid !== payment_id) return;
    force_close_socket(payment_id).then(() => {
        stop_nfc_scan();
        update_boltcard(true);
        lnd_poll_invoice(proxy_host, proxy_key, invoice_mode, invoice_result, payment_id, node_id);
        set_ping(invoice_result.hash, function() {
            lnd_poll_invoice(proxy_host, proxy_key, invoice_mode, invoice_result, payment_id, node_id);
        }, 3000);
    });
}

// Handles API request failures during NFC card payment processing
function handle_nfc_api_error(xhr, status, error) {
    const error_data = xhr || status || error;
    fail_dialogs(null, {
        "error": error_data
    });
    glob_const.paymentdialogbox.removeClass("accept_lnd transacting");
    closenotify();
    glob_let.ndef_processing = false;
}

// Displays temporary error messages in payment dialog during NFC operations
function show_nfc_error(error_text) {
    const payment_dialog = $("#paymentdialogbox"),
        status_panel = payment_dialog.find(".brstatuspanel"),
        status_header = status_panel.find("h2");
    status_header.text(error_text);
    payment_dialog.addClass("accept_lnd transacting pd_error");
    play_audio("funk");
    closenotify();
    glob_let.ndef_processing = false;
    setTimeout(function() {
        payment_dialog.removeClass("accept_lnd transacting pd_error");
        status_header.text(tl("waitingforpayment"));
    }, 5000);
}

// Initializes NFC controller with abort signal for scan operations
function setup_nfc_controller() {
    glob_let.ctrl = new AbortController();
    console.log("Waiting for NDEF messages.");
    glob_let.ctrl.signal.onabort = () => {
        console.log("Done waiting for NDEF messages.");
    };
}

// Terminates active NFC scanning operation and cleans up controller
function stop_nfc_scan() {
    if (glob_const.ndef && glob_let.ctrl) {
        glob_let.ctrl.abort();
        glob_let.ctrl = null;
    }
}

// Polls Lightning Network node for payment request status with automatic retry
function lnd_poll_data(proxy_host, proxy_key, payment_id, node_id, invoice_mode) {
    if (is_openrequest()) { // only when request is visible
        ln_api(proxy_host, {
            "fn": "ln-request-status",
            "id": payment_id,
            "x-api": proxy_key
        }).done(function(response) {
            poll_animate();
            const error = response.error;
            if (error) {
                const default_error = tl("unabletoconnect"),
                    error_message = err_text(error, default_error);
                notify(error_message, 500000);
                return;
            }
            const proxy_version = response.version;
            if (proxy_version < glob_const.proxy_version) {
                proxy_alert(proxy_version);
            }
            if (response.pid == payment_id) {
                if (response.status === "pending" && response.bolt11) {
                    stop_monitors(payment_id);
                    set_dialog_timeout();
                    lnd_poll_invoice(proxy_host, proxy_key, invoice_mode, response, payment_id, node_id);
                    set_ping(response.hash, function() {
                        lnd_poll_invoice(proxy_host, proxy_key, invoice_mode, response, payment_id, node_id);
                    }, 5000);
                    return;
                }
                if (response.status === "confirm" && !glob_let.lnd_confirm) {
                    glob_let.lnd_confirm = true;
                    glob_const.paymentdialogbox.addClass("accept_lnd");
                    notify(tl("acceptthepayment"), 500000);
                    play_audio("blip");
                }
                return;
            }
            lnd_poll_data_fail(payment_id);
        }).fail(function(xhr, status, error) {
            lnd_poll_data_fail(payment_id);
        });
        return;
    }
    force_close_socket();
}

// Monitors Lightning Network invoice payment status with callback handling
function lnd_poll_invoice(proxy_host, proxy_key, imp, invoice_data, payment_id, node_id) {
    if (is_openrequest()) { // only when request is visible
        const hash = invoice_data.request_id || invoice_data.hash;
        ln_api(proxy_host, {
            "fn": "ln-invoice-status",
            imp,
            hash,
            "id": payment_id,
            "nid": node_id,
            "callback": "yes",
            "type": request.requesttype,
            "x-api": proxy_key
        }).done(function(response) {
            poll_animate();
            const payment_status = response.status;
            if (payment_status) {
                request.address = "lnurl"; // make it a lightning request
                invoice_received(); // terminate loading animation
                notify(tl("waitingforpayment"), 500000);
                helper.lnd.invoice = response;
                const tx_data = lnd_tx_data(response);
                validate_confirmations(tx_data, true, true);
                glob_const.paymentdialogbox.removeClass("blockd");
                if (payment_status === "paid") {
                    stop_monitors(invoice_data.hash);
                    helper.currencylistitem.removeData("url");
                    br_remove_local("editurl");
                    br_remove_session("lndpid");
                    closenotify();
                    return;
                }
            }
        });
        return;
    }
    force_close_socket();
}

// Handles connection failures during Lightning Network payment status polling
function lnd_poll_data_fail(payment_id) {
    stop_monitors(payment_id);
    br_offline(true);
}

// Update boltcard status
function update_boltcard(status) {
    const fetch_id = get_request_id();
    if (fetch_id) {
        update_request({
            "requestid": fetch_id,
            "boltcard": status
        }, false);
    }
    request.boltcard = status;
}

// ** Bitcoin & Bitcoin-like Cryptocurrencies: **

// Attempts WebSocket connection to BlockCypher API with fallback to local WebSocket if running locally
function blockcypherws(socket_node, wallet_address) {
    if (glob_let.local === true) {
        blockcypher_websocket(socket_node, wallet_address);
        return;
    }
    handle_socket_fails(socket_node, wallet_address);
}

// Establishes WebSocket connection to BlockCypher API for transaction confirmation monitoring with automatic ping maintenance
function blockcypher_websocket(socket_node, wallet_address) {
    build_socket(socket_node, wallet_address, {
        "endpoint": socket_node.url + request.currencysymbol + "/main",
        "subscribe": {
            "event": "tx-confirmation",
            "address": wallet_address,
            "token": get_blockcypher_apikey()
        },
        "ping": {
            "event": "ping"
        },
        "on_message": function(msg_data) {
            if (msg_data.event === "pong") return null;
            if (!msg_data.hash) return null;
            const setconfirmations = request.set_confirmations || 0,
                tx_details = blockcypher_poll_data(msg_data, setconfirmations, request.currencysymbol, wallet_address);
            if (tx_details.double_spend) {
                const alert_content = "<h2 class='icon-warning'>Double spend detected</h2>";
                popdialog(alert_content, "canceldialog");
                return null;
            }
            return tx_details;
        }
    });
}

// Establishes WebSocket connection to Blockchain.info for Bitcoin address monitoring with transaction validation
function blockchain_btc_socket(socket_node, wallet_address) {
    build_socket(socket_node, wallet_address, {
        "endpoint": socket_node.url,
        "subscribe": {
            "op": "addr_sub",
            "addr": wallet_address
        },
        "ping": {
            "op": "ping"
        },
        "on_message": function(msg_data) {
            const tx_data = msg_data.x;
            if (!tx_data || !tx_data.hash) return null;
            const setconfirmations = request.set_confirmations || 0;
            return blockchain_ws_data(tx_data, setconfirmations, request.currencysymbol, wallet_address);
        }
    });
}

// Establishes WebSocket connection to Blockchain.info for BCH address monitoring with CashAddr format handling
function blockchain_bch_socket(socket_node, wallet_address) {
    const clean_address = (wallet_address.indexOf("bitcoincash:") > -1) ? wallet_address.split("bitcoincash:").pop() : wallet_address;
    build_socket(socket_node, wallet_address, {
        "endpoint": socket_node.url,
        "subscribe": {
            "op": "addr_sub",
            "addr": "bitcoincash:" + clean_address
        },
        "ping": {
            "op": "ping"
        },
        "on_message": function(msg_data) {
            const tx_data = msg_data.x;
            if (!tx_data || !tx_data.hash) return null;
            const legacy_format = bch_legacy(wallet_address),
                setconfirmations = request.set_confirmations || 0;
            return blockchain_ws_data(tx_data, setconfirmations, request.currencysymbol, wallet_address, legacy_format);
        }
    });
}

// Establishes WebSocket connection to mempool.space for real-time Bitcoin transaction monitoring with address tracking
function mempoolspace_btc_socket(socket_node, wallet_address) {
    build_socket(socket_node, wallet_address, {
        "endpoint": socket_node.url,
        "subscribe": {
            "track-address": wallet_address
        },
        "ping": {
            "action": "ping"
        },
        "on_message": function(msg_data) {
            const tx_batch = msg_data["address-transactions"];
            if (!tx_batch) return null;
            const tx_data = tx_batch[0];
            if (!tx_data || !tx_data.txid) return null;
            const setconfirmations = request.set_confirmations || 0;
            return mempoolspace_ws_data(tx_data, setconfirmations, request.currencysymbol, wallet_address);
        }
    });
}

// BCH mempool forks reject CashAddr in "track-address", so subscribe by scriptPubKey
function mempool_bch_socket(socket_node, wallet_address) {
    const script_pub = address_to_scripthash(wallet_address, "bitcoin-cash").script_pub_key;
    build_socket(socket_node, wallet_address, {
        "endpoint": socket_node.url,
        "subscribe": {
            "track-scriptpubkeys": [script_pub]
        },
        "ping": {
            "action": "ping"
        },
        "on_message": function(msg_data) {
            const tx_data = msg_data["multi-scriptpubkey-transactions"]?.[script_pub]?.mempool?.[0];
            if (!tx_data || !tx_data.txid) return null;
            const setconfirmations = request.set_confirmations || 0;
            return mempool_bch_ws_data(tx_data, setconfirmations, request.currencysymbol, script_pub);
        }
    });
}

// Electrum Cash only pushes a status hash, so history and tx are fetched over the same socket
function electrum_bch_socket(socket_node, wallet_address) {
    const script = address_to_scripthash(wallet_address, request.payment),
        seen = new Set(),
        send = (id, method, params) => glob_let.sockets[wallet_address]?.send(JSON.stringify({
            id,
            method,
            params
        }));
    build_socket(socket_node, wallet_address, {
        "endpoint": socket_node.url,
        "subscribe": {
            "id": "version",
            "method": "server.version",
            "params": ["bitrequest", "1.4"]
        },
        "ping": {
            "id": "ping",
            "method": "server.ping",
            "params": []
        },
        "on_message": function(msg_data) {
            const result = msg_data.result;
            if (msg_data.id === "version") {
                send("sub", "blockchain.scripthash.subscribe", [script.hash]);
                return null;
            }
            if (msg_data.method === "blockchain.scripthash.subscribe") {
                send("history", "blockchain.scripthash.get_history", [script.hash]);
                return null;
            }
            if (msg_data.id === "sub") {
                if (msg_data.error) {
                    glob_let.sockets[wallet_address]?.close();
                } else if (result) {
                    send("baseline", "blockchain.scripthash.get_history", [script.hash]);
                }
                return null;
            }
            if (msg_data.id === "baseline") {
                result?.forEach(entry => seen.add(entry.tx_hash));
                return null;
            }
            if (msg_data.id === "history") {
                result?.filter(entry => !seen.has(entry.tx_hash)).forEach(entry => {
                    seen.add(entry.tx_hash);
                    send("tx", "blockchain.transaction.get", [entry.tx_hash, true]);
                });
                return null;
            }
            if (msg_data.id !== "tx" || !result?.txid) return null;
            const setconfirmations = request.set_confirmations || 0,
                tx_details = electrum_bch_ws_data(result, setconfirmations, request.currencysymbol, script.script_pub_key);
            return (tx_details.transactiontime > request.rq_init) ? tx_details : null;
        }
    });
}

// Establishes WebSocket connection to chain.so for Bitcoin, Litecoin, Dogecoin
// address monitoring with transaction validation.
//
// Intentionally does NOT use build_socket(): chain.so's WS protocol is a
// change-notifier, not a tx-delivery channel. The socket only signals
// "address has new activity"; the actual tx data is fetched by polling
// (start_address_monitor) after the socket fires. The socket stays open
// across notifications, and the 20s keepalive matches what chain.so's
// connection timeout requires.
function sochain_socket(socket_node, wallet_address, network) {
    if (glob_let.sockets[wallet_address]) {
        return;
    }
    const ws_endpoint = socket_node.url,
        socket = glob_let.sockets[wallet_address] = new WebSocket(ws_endpoint);
    socket.onopen = function(e) {
        socket_info(socket_node, true);
        socket.send(JSON.stringify({
            "type": "address",
            network,
            "data": wallet_address
        }));
        set_ping(wallet_address, function() {
            socket.send(JSON.stringify({
                "type": "keepalive"
            }));
            poll_animate();
        }, 20000);
    };
    socket.onmessage = function(e) {
        try {
            const msg_data = JSON.parse(e.data),
                tx_data = msg_data.data;
            if (tx_data.update_available) {
                start_address_monitor(null, null, true);
            }
        } catch (error) {
            console.error("Error parsing WebSocket message:", error);
        }
    };
    socket.onclose = function(e) {
        handle_socket_close(socket_node, wallet_address);
    };
    socket.onerror = function(e) {
        console.error("Socket error:", socket_node.url);
    };
}

function insight_dash_socket(socket_node, wallet_address) {
    if (glob_let.sockets[wallet_address]) {
        return;
    }
    const socket = glob_let.sockets[wallet_address] = new WebSocket(socket_node.url + "socket.io/?EIO=3&transport=websocket");
    socket.onopen = function(e) {
        set_ping(wallet_address, function() {
            socket.send("2");
            poll_animate();
        }, 20000);
    };
    socket.onmessage = function(e) {
        const frame = e.data;
        if (frame === "2") {
            socket.send("3");
            return;
        }
        if (frame.slice(0, 2) === "40") {
            socket_info(socket_node, true);
            socket.send("42" + JSON.stringify(["subscribe", "inv"]));
            return;
        }
        if (frame.slice(0, 2) !== "42") return;
        try {
            const [event, tx] = JSON.parse(frame.slice(2));
            if (event !== "tx" && event !== "txlock") return;
            const tx_details = insight_ws_data(tx, request.set_confirmations || 0, request.currencysymbol, wallet_address);
            if (tx_details && tx_details.ccval > 0) {
                force_close_socket().then(() => {
                    start_transaction_monitor(tx_details);
                });
            }
        } catch (error) {
            console.error("Error parsing WebSocket message:", error);
        }
    };
    socket.onclose = function(e) {
        handle_socket_close(socket_node, wallet_address);
    };
    socket.onerror = function(e) {
        console.error("Socket error:", socket_node.url);
    };
}

// ** Ethereum & Layer-2 Networks: **

// Configures WebSocket connections for Ethereum L1/L2 networks and ERC20 tokens with provider-specific routing
function init_eth_sockets(params, token_contracts) {
    const {
        payment_type,
        socket_node,
        wallet_address,
        retry
    } = params;
    // Always scan for layer 1
    if (payment_type === "ethereum") {
        if (socket_node.name === glob_const.main_alchemy_socket || socket_node.name === "alchemy") {
            alchemy_eth_websocket(socket_node, wallet_address); // L1 Alchemy
        } else {
            web3_eth_websocket(socket_node, wallet_address); // L1 Infura
        }
    } else {
        web3_erc20_websocket(socket_node, wallet_address, token_contracts.main, sha_sub(socket_node.url + "main", 15));
    }
    if (retry) return;
    // Check for layer 2
    initialize_layer2_connections(payment_type, wallet_address, token_contracts);
}

// Establishes WebSocket connection to Alchemy API for monitoring pending Ethereum transactions with address filtering
function alchemy_eth_websocket(socket_node, wallet_address) {
    const base_url = socket_node.url,
        main_alchemy_socket = glob_const.main_alchemy_socket,
        base_url_length = base_url.length,
        main_socket_length = main_alchemy_socket.length,
        has_apikey = str_includes(base_url, main_alchemy_socket) && ((base_url_length - main_socket_length) > 25),
        ws_endpoint = has_apikey ? complete_url(base_url) : base_url + get_alchemy_apikey();
    build_socket(socket_node, wallet_address, {
        "endpoint": ws_endpoint,
        "subscribe": {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "eth_subscribe",
            "params": ["alchemy_pendingTransactions", {
                "toAddress": [wallet_address],
                "hashesOnly": false
            }]
        },
        "ping": {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "eth_chainId",
            "params": []
        },
        "on_message": function(msg_data) {
            const tx_data = q_obj(msg_data, "params.result");
            if (!tx_data || !tx_data.hash || !addr_eq(tx_data.to, wallet_address)) return null;
            const setconfirmations = request.set_confirmations || 0;
            return infura_block_data(tx_data, setconfirmations, request.currencysymbol);
        }
    });
}

// Establishes WebSocket connection to Ethereum node for monitoring new blocks with RPC-based transaction filtering
function web3_eth_websocket(socket_node, wallet_address) {
    const network_type = socket_node.network,
        base_url = socket_node.url,
        infura_key = get_infura_apikey(base_url),
        ws_endpoint = base_url + infura_key,
        socket_id = sha_sub(ws_endpoint, 10);
    if (glob_let.sockets[socket_id]) {
        return;
    }
    const socket = glob_let.sockets[socket_id] = new WebSocket(ws_endpoint);
    socket.onopen = function(e) {
        socket_info(socket_node, true);
        socket.send(JSON.stringify({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "eth_subscribe",
            "params": ["newHeads"]
        }));
        const ping_payload = JSON.stringify({
            "jsonrpc": "2.0",
            "id": 2,
            "method": "eth_chainId",
            "params": []
        });
        set_ping(socket_id, function() {
            socket.send(ping_payload);
            poll_animate();
        }, 55000);
    };
    socket.onmessage = function(e) {
        try {
            const msg_data = JSON.parse(e.data),
                block_data = q_obj(msg_data, "params.result");
            if (block_data && block_data.hash) {
                const api_data = helper ? q_obj(helper, "api_info.data") : null;
                if (!api_data) return;
                const node_url = api_data.default === false ? api_data.url : glob_const.main_eth_node;
                const fetch_block = (retry) => api_proxy(eth_params(node_url, retry ? 0 : 25, "eth_getBlockByHash", [block_data.hash, true])).fail(function() {
                    if (!retry) setTimeout(() => fetch_block(true), 3000);
                }).done(function(response) {
                    const result_data = inf_result(response),
                        transactions = result_data?.transactions;
                    if (!transactions && !retry) {
                        setTimeout(() => fetch_block(true), 3000);
                        return;
                    }
                    if (transactions) {
                        const setconfirmations = request.set_confirmations || 0;
                        let accepted = false;
                        $.each(transactions, function(i, tx) {
                            if (addr_eq(tx.to, wallet_address) === true) {
                                const tx_details = infura_block_data(tx, setconfirmations, request.currencysymbol, block_data.timestamp);
                                if (!(tx_details.ccval > 0)) return;
                                eth_tx_reverted(node_url, tx.hash).done(function(reverted) {
                                    if (reverted || accepted) return;
                                    accepted = true;
                                    force_close_socket().then(() => {
                                        start_transaction_monitor(tx_details);
                                        if (network_type) {
                                            initialize_network_status(socket_node, "paid");
                                        }
                                    });
                                });
                            }
                        });
                    }
                });
                fetch_block();
            }
        } catch (error) {
            console.error("Error parsing WebSocket message:", error);
        }
    };
    socket.onclose = function(e) {
        handle_socket_close(socket_node, socket_id, wallet_address);
    };
    socket.onerror = function(e) {
        console.error("Socket error:", socket_node.url);
    };
}

// Establishes WebSocket connection for monitoring ERC20 token transfers using contract event logs
function web3_erc20_websocket(socket_node, wallet_address, contract_address, socket_id) {
    if (glob_let.sockets[socket_id]) {
        return;
    }
    const network_type = socket_node.network,
        base_url = complete_url(socket_node.url),
        infura_key = get_infura_apikey(base_url),
        ws_endpoint = infura_key ? base_url + "/" + infura_key : base_url,
        transfer_topic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
        socket = glob_let.sockets[socket_id] = new WebSocket(ws_endpoint);
    socket.onopen = function(e) {
        socket_info(socket_node, true);
        const ping_payload = JSON.stringify({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "eth_subscribe",
            "params": [
                "logs",
                {
                    "address": contract_address,
                    "topics": [transfer_topic]
                }
            ]
        });
        socket.send(ping_payload);
        set_ping(socket_id, function() {
            socket.send(JSON.stringify({
                "jsonrpc": "2.0",
                "id": 2,
                "method": "eth_chainId",
                "params": []
            }));
            poll_animate();
        }, 55000);
    };
    socket.onmessage = function(e) {
        try {
            const msg_data = JSON.parse(e.data),
                log_data = q_obj(msg_data, "params.result");
            if (log_data && !log_data.removed && log_data.topics && log_data.topics.length === 3 && log_data.topics[0] === transfer_topic) {
                const target_address = log_data.topics[2];
                if (!target_address || addr_eq(target_address.slice(-40), wallet_address) !== true) return;
                const contract_data = log_data.data.slice(2),
                    raw_value = hex_to_number_string(contract_data),
                    token_decimals = network_type ? get_l2_decimals(network_type, contract_address) : request.decimals,
                    token_amount = to_ccval(raw_value, token_decimals);
                if (!Number.isFinite(token_amount) || token_amount <= 0) return;
                const setconfirmations = request.set_confirmations || 0,
                    tx_details = {
                        "ccval": token_amount,
                        "transactiontime": now_utc(),
                        "txhash": log_data.transactionHash,
                        "confirmations": 0,
                        setconfirmations,
                        "ccsymbol": request.currencysymbol,
                        "eth_layer2": network_type
                    };
                force_close_socket().then(() => {
                    start_transaction_monitor(tx_details);
                    if (network_type) {
                        initialize_network_status(socket_node, "paid");
                    }
                });
            }
        } catch (error) {
            console.error("Error parsing WebSocket message:", error);
        }
    };
    socket.onclose = function(e) {
        if (e.code === 1008) {
            console.error("Disconnected from " + socket_node.url);
            handle_socket_fails(socket_node, wallet_address, socket_id, network_type);
            return;
        }
        handle_socket_close(socket_node, socket_id, wallet_address, network_type);
    };
    socket.onerror = function(e) {
        console.error("Socket error:", socket_node.url);
    };
}

// ** Other Cryptocurrencies: **

// Establishes WebSocket connection for Nano network with confirmation subscription and XRB/NANO prefix handling
function nano_socket(socket_node, wallet_address) {
    const normalized_address = (wallet_address.match("^xrb")) ? "nano_" + wallet_address.split("_").pop() : wallet_address; // change nano address prefix xrb_ to nano untill websocket support
    build_socket(socket_node, wallet_address, {
        "endpoint": socket_node.url,
        "subscribe": {
            "action": "subscribe",
            "topic": "confirmation",
            "all_local_accounts": true,
            "options": {
                "accounts": [normalized_address]
            },
            "ack": true
        },
        "ping": {
            "action": "ping"
        },
        "on_message": function(msg_data) {
            const tx_data = (msg_data.message) ? msg_data.message : (msg_data.account) ? msg_data : null;
            if (!tx_data) return null;
            if (tx_data.account === wallet_address) return null; // block outgoing transactions
            if (!tx_data.hash) return null;
            const reciever = tx_data?.block?.link_as_account;
            if (reciever && !addr_eq(reciever, normalized_address)) return null; // block non matching transactions
            const tx_details = nano_scan_data(tx_data),
                tx_time = tx_details.transactiontime,
                time_delta = Math.abs(tx_time - now_utc());
            return (time_delta < 60000) ? tx_details : null; // filter transactions longer then a minute ago
        }
    });
}

// ** Kaspa: **

// Queries PNN resolvers for a TLS node and converts its Borsh endpoint to wRPC JSON
async function resolve_kaspa_wrpc() {
    const resolvers = glob_const.kaspa_resolvers.slice().sort(() => Math.random() - 0.5).slice(0, 6),
        ctrl = new AbortController(),
        timer = setTimeout(() => ctrl.abort(), 4000);
    try {
        return await Promise.any(resolvers.map(async function(resolver) {
            const response = await fetch(resolver + "/v2/kaspa/mainnet/tls/wrpc/borsh", {
                "signal": ctrl.signal
            });
            if (!response.ok) throw resolver;
            const node = await response.json(),
                json_url = node.url ? node.url.replace(/\/wrpc\/borsh\/?$/, "/wrpc/json") : null;
            if (!json_url || json_url === node.url) throw resolver;
            return json_url;
        }));
    } catch (error) {
        console.error("Kaspa resolvers unreachable");
        return null;
    } finally {
        clearTimeout(timer);
        ctrl.abort();
    }
}

// Subscribes to node-level UtxosChanged for the request address (custom wRPC JSON url or PNN)
function kaspa_socket(socket_node, wallet_address) {
    const node_url = socket_node.url,
        endpoint = (node_url && /\/wrpc\/json\/?$/.test(node_url)) ? Promise.resolve(node_url) : resolve_kaspa_wrpc();
    endpoint.then(function(ws_url) {
        if (!is_openrequest()) return;
        if (!ws_url) {
            handle_socket_fails(socket_node, wallet_address);
            return;
        }
        build_socket(socket_node, wallet_address, {
            "endpoint": ws_url,
            "subscribe": {
                "id": 1,
                "method": "subscribe",
                "params": {
                    "UtxosChanged": {
                        "addresses": [wallet_address]
                    }
                }
            },
            "ping": {
                "id": 2,
                "method": "ping",
                "params": {}
            },
            "ping_interval": 30000,
            "on_message": function(msg_data) {
                if (msg_data.method !== "utxosChangedNotification") return null;
                const added = q_obj(msg_data, "params.UtxosChanged.added") || [],
                    own_outputs = added.filter(entry => entry.address === wallet_address);
                if (!own_outputs.length) return null;
                const txhash = own_outputs[0].outpoint.transactionId,
                    sompi = own_outputs.reduce((sum, entry) => entry.outpoint.transactionId === txhash ? sum + entry.utxoEntry.amount : sum, 0);
                return {
                    "ccval": sompi / 1e8,
                    "transactiontime": now_utc(),
                    txhash,
                    "confirmations": 0,
                    "setconfirmations": request.set_confirmations || 0,
                    "ccsymbol": "kas"
                };
            }
        });
    });
}