// Initiates transaction monitoring and sets UI state for payment processing
function start_transaction_monitor(tx_data, api_data, retry) {
    // Entering the tx-monitoring phase — clear per-request retry budgets so
    // the new phase gets a fresh allowance.
    if (request) request.attempts = {};
    glob_let.rpc_attempts = {};
    glob_let.apikey_fails = false;
    route_transaction_monitor(tx_data, api_data, retry);
    glob_const.paymentdialogbox.addClass("transacting");
    if (!request.paymenttimestamp && tx_data.transactiontime) {
        request.paymenttimestamp = tx_data.transactiontime;
    }
}

// Directs transaction monitoring to appropriate chain (L1/L2) based on transaction data
function route_transaction_monitor(tx_data, api_dat, retry) {
    const url_params = get_urlparameters();
    if (url_params.xss) {
        return;
    }
    if (tx_data) {
        if (is_openrequest()) {
            if (request) {
                const txhash = tx_data.txhash;
                if (txhash) {
                    const zero_conf = (tx_data.setconfirmations) ? false : true,
                        status = validate_confirmations(tx_data, zero_conf);
                    if (status === "paid") {
                        return;
                    }
                    const is_layer2 = tx_data.eth_layer2;
                    if (is_layer2) {
                        request.txhash = txhash;
                        monitor_layer2(is_layer2, api_dat, retry);
                        return;
                    }
                    monitor_main_chain(tx_data, api_dat, retry);
                    return;
                }
            }
        }
    }
    glob_const.paymentdialogbox.removeClass("transacting");
}

// Monitors Layer 1 blockchain transactions with configurable retry intervals
function monitor_main_chain(tx_data, api_dat, retry) {
    clear_polling_timeout();
    const timeout = retry ? 10 : 30000,
        api_data = api_dat || q_obj(helper, "api_info.data"),
        rdo = { // request data object
            "requestid": request.requestid,
            "pending": "polling",
            "txdat": tx_data,
            "source": "tx_polling",
            "setconfirmations": tx_data.setconfirmations,
            "cachetime": 25
        },
        rd = { // custom request data
            "requestid": request.requestid,
            "payment": request.payment,
            "erc20": request.erc20,
            "token_contract": request.token_contract,
            "txhash": tx_data.txhash || request.txhash,
            "currencysymbol": request.currencysymbol,
            "address": request.address,
            "decimals": request.decimals,
            "viewkey": request.viewkey
        };
    glob_let.tpto = setTimeout(function() {
        route_api_request(rd, api_data, rdo);
    }, timeout);
}

// Monitors Layer 2 blockchain transactions using network-specific API endpoints
function monitor_layer2(eth_layer2, api_dat, retry) {
    init_fetch_l2_contracts({ // route to fetch contracts
        "currency": request.payment,
        "name": "monitor_l2_contracts",
        "params": {
            eth_layer2,
            api_dat,
            retry
        }
    });
}

// Monitors Layer 2 blockchain transactions using network-specific API endpoints with fetched contracts
function monitor_l2_contracts(params, contracts_list) {
    clear_polling_timeout();
    const {
        eth_layer2,
        api_dat,
        retry
    } = params;
    const timeout = retry ? 10 : 30000,
        currency = request.payment,
        l2_config = get_layer2_config(currency),
        api_data = api_dat || get_network_node_config(currency, eth_layer2, l2_config[eth_layer2], "apis"),
        contract = contracts_list[eth_layer2];
    glob_let.tpto = setTimeout(function() {
        start_layer2_polling(api_data, contract);
    }, timeout);
}

// Terminates the active transaction polling timeout
function clear_polling_timeout() {
    clearTimeout(glob_let.tpto);
    glob_let.tpto = 0;
}

// Sets up periodic monitoring of wallet address for incoming transactions
function start_address_monitor(time_out, api_dat, retry) {
    const addr_id = request.address,
        poll_interval = time_out || 7000,
        setconfirmations = request.set_confirmations || 0,
        cache_time = (poll_interval - 1000) / 1000,
        rdo = { // request data object
            "requestid": request.requestid,
            "request_timestamp": request.rq_init,
            setconfirmations,
            "pending": "scanning",
            "erc20": request.erc20,
            "source": "addr_polling",
            "timeout": poll_interval,
            "cachetime": cache_time
        };
    const api_data = api_dat || q_obj(helper, "api_info.data");
    glob_let.tx_count = 1000000; // reset tx count
    if (api_data) {
        if (retry) {
            stop_monitors(addr_id);
            check_address_transactions(rdo, api_data);
        }
        socket_info({
            "url": api_data.name
        }, true, true);
        set_ping(addr_id, function() {
            try {
                check_address_transactions(rdo, api_data);
            } catch (err) {
                console.error("error", err);
                stop_monitors(addr_id);
            }
        }, poll_interval);
        return;
    }
    notify(tl("websocketoffline"), 500000, "yes");
}

// Executes a single polling cycle to check for new transactions at specified address
function check_address_transactions(rdo, api_data) {
    route_api_request(request, api_data, rdo);
    poll_animate();
    socket_info(api_data, true, true);
}

// Custom Polling

// Monero RPC

// Establishes initial connection to Monero node with view key authentication
function init_xmr_polling(api_dat, retry) {
    glob_let.xmr_indexed = {
        "mempool": [],
        "blocks": [],
        "pending": {},
        "beat": 0
    };
    const wallet_address = request.address,
        viewkey = request.viewkey || get_vk(wallet_address);
    if (viewkey) {
        const address = viewkey.account || wallet_address,
            xmr_key = viewkey.vk,
            api_data = api_dat || q_obj(helper, "api_info.data"),
            node_name = api_data.name;
        request.monitored = true;
        closenotify();
        if (node_name === "xmr_node") {
            connect_xmr_node(api_data, address, xmr_key, retry);
            return;
        }
    }
    request.monitored = false;
    br_offline();
    return;
}

// Establishes initial connection to Monero node with view key authentication
function connect_xmr_node(api_data, address, vk, retry) {
    const timeout = retry ? 0 : 10000;
    socket_info({
        "url": api_data.url
    }, true, true);
    if (timeout) {
        glob_let.tpto = setTimeout(function() {
            poll_xmr(api_data, address, vk);
        }, timeout);
        return;
    }
    poll_xmr(api_data, address, vk, retry);
}

// Periodically checks the Monero mempool for incoming transactions.
function poll_xmr(api_data, address, vk, retry) {
    const spk = get_spend_pubkey_from_address(address);
    if (retry) {
        poll_animate();
        xmr_get_latest_block_hash(api_data, vk, spk);
        if (retry === "post_scan") { // poll once on postscan
            return;
        }
    }
    set_ping(address, function() {
        try {
            poll_animate();
            xmr_get_latest_block_hash(api_data, vk, spk);
        } catch (err) {
            console.error("error", err);
            stop_monitors(address);
        }
    }, 12000); // poll every 12 seconds, be gentle on the host
}

// Builds an api_proxy call for a Monero JSON-RPC method
function xmr_rpc(api_data, method, params) {
    const node = api_data.url,
        proxy = node.includes(".onion") || glob_const.inframe,
        rpc_data = {
            "jsonrpc": "2.0",
            "id": "0",
            method
        };
    if (params) {
        rpc_data.params = params;
    }
    return api_proxy({
        "api_url": node + "/json_rpc",
        proxy,
        "params": {
            "method": "POST",
            "contentType": "application/json",
            "data": rpc_data,
        }
    });
}

function xmr_get_latest_block_hash(api_data, vk, spk) {
    const scan = glob_let.xmr_indexed;
    if (now_utc() - scan.beat < 30000) return;
    scan.beat = now_utc();
    xmr_rpc(api_data, "get_last_block_header").done(function(e) {
        const response = br_result(e).result;
        if (response) {
            const latest_block_height = q_obj(response, "result.block_header.height"),
                pre_start_index = request.xmr_block_index; // last block before start request
            if (latest_block_height && pre_start_index) {
                const start_index = pre_start_index + 1; // first potential block
                if (latest_block_height >= start_index) {
                    const range = create_range_array(start_index, latest_block_height),
                        indexed_blocks = glob_let.xmr_indexed.blocks,
                        filtered_range = (indexed_blocks.length > 0) ? remove_array_items(range, indexed_blocks) : range;
                    if (filtered_range.length) {
                        xmr_process_block_range(api_data, filtered_range, vk, spk);
                        return;
                    }
                }
            }
        }
        // only scan mempool
        xmr_get_mempool_hashes(api_data, [], vk, spk);
    }).fail(function(error) {
        handle_xmr_rpc_fails(api_data);
    });
}

// This is the new "controller" function that manages the recursive loop.
function xmr_process_block_range(api_data, range, vk, spk) {
    const range_length = range.length,
        scan = glob_let.xmr_indexed;

    function process_next_block(index, total_hashes) {
        if (scan !== glob_let.xmr_indexed) return;
        scan.beat = now_utc();
        if (index >= range_length) {
            console.log("Finished processing all blocks in range. Total hashes found in blocks: ", total_hashes.length);
            xmr_get_mempool_hashes(api_data, total_hashes, vk, spk);
            return;
        }
        const height = range[index];
        console.log("Processing block height: " + height);
        xmr_get_block_txs(api_data, height, (found_hashes) => {
            const newtotal_hashes = total_hashes.concat(found_hashes);
            setTimeout(() => {
                process_next_block(index + 1, newtotal_hashes);
            }, 500); // 500ms delay
        });
    }
    process_next_block(0, []);
}

// XMR get block by height
function xmr_get_block_txs(api_data, height, callback) {
    xmr_rpc(api_data, "get_block", {
        height
    }).done(function(e) {
        const response = br_result(e).result;
        if (q_obj(response, "result.block_header")) {
            const txs_hashes = response.result.tx_hashes || [];
            glob_let.xmr_indexed.pending[height] = txs_hashes;
            callback(txs_hashes);
            return;
        }
        callback([]);
    }).fail(function(error) {
        console.error("Failed to fetch block " + height + ":", error);
        callback([]);
    });
}

// get transaction pool hashes
function xmr_get_mempool_hashes(api_data, txs_hashes, vk, spk) {
    setTimeout(() => {
        const node = api_data.url,
            proxy = node.includes(".onion") || glob_const.inframe;
        api_proxy({
            "api_url": node + "/get_transaction_pool_hashes",
            proxy,
            "params": {
                "method": "POST",
                "headers": {
                    "Content-Type": "application/json"
                }
            }
        }).done(function(e) {
            const response = br_result(e).result;
            if (response) {
                const pool_hashes = response.tx_hashes;
                if (pool_hashes && pool_hashes.length > 0) {
                    const all_hashes = pool_hashes.concat(txs_hashes);
                    xmr_get_transactions(api_data, all_hashes, vk, spk);
                    return;
                }
            }
            xmr_get_transactions(api_data, txs_hashes, vk, spk);
        }).fail(function(error) {
            xmr_get_transactions(api_data, txs_hashes, vk, spk);
        });
    }, 500); // 500ms delay
}

// Fetches and processes transaction details for a given list of hashes in chunks.
function xmr_get_transactions(api_data, hashes, vk, spk) {
    const config = {
            "chunk_size": 50,
            "delay_ms": 250, // Delay between chunks
            "max_retries": 3, // Maximum retry attempts per chunk
            "retry_delay_ms": 1000,
            "scan": glob_let.xmr_indexed
        },
        xmr_pool = glob_let.xmr_indexed.mempool,
        filtered_hashes = (xmr_pool.length > 0) ? remove_array_items(hashes, xmr_pool) : hashes,
        chunks = [],
        fhl = filtered_hashes.length;
    for (let i = 0; i < fhl; i += config.chunk_size) {
        chunks.push(filtered_hashes.slice(i, i + config.chunk_size));
    }
    console.log("Total hashes: " + hashes.length);
    console.log("Total filtered_hashes: " + fhl);
    console.log("Number of chunks: " + chunks.length);
    // Start processing
    process_chunks_sequentially(api_data, chunks, vk, spk, config, 0, []);
}

// Sequentially processes chunks of transaction hashes with delays and retry logic.
function process_chunks_sequentially(api_data, chunks, vk, spk, config, index, all_incoming, retry_count = 0) {
    if (config.scan !== glob_let.xmr_indexed) return;
    config.scan.beat = index < chunks.length ? now_utc() : 0;
    // Check if all chunks have been processed
    if (index >= chunks.length) {
        sync_xmr_blocks();
        const total_length = all_incoming.length;
        console.log("✓ All chunks processed!");
        console.log("Total incoming transactions found: " + total_length);
        if (total_length > 0 && render_incoming_xmr(all_incoming, api_data)) {
            return;
        }
        console.log("No incoming transactions found in mempool")
        if (glob_let.post_scan) { // close dialog if post scan
            cancel_post_scan();
        }
        return;
    }
    // Add delay before each request (except the first one and retries)
    const wait_time = (index === 0 || retry_count > 0) ? 0 : config.delay_ms;
    setTimeout(() => {
        const current_chunk = chunks[index],
            attempt_info = retry_count > 0 ? " (Retry " + (retry_count / config.max_retries) + ")" : "",
            api_rpc_url = api_data.url,
            proxy = api_rpc_url.includes(".onion") || glob_const.inframe;
        console.log("Processing chunk " + (index + 1) + "/" + chunks.length + " (" + current_chunk.length + " hashes) " + attempt_info);
        api_proxy({
            "api_url": api_data.url + "/get_transactions",
            proxy,
            "params": {
                "method": "POST",
                "data": {
                    "txs_hashes": current_chunk
                },
                "headers": {
                    "Content-Type": "application/json"
                }
            }
        }).done(function(e) {
            const response = br_result(e).result;
            if (response && response.txs) {
                const incoming = filter_incoming_transactions(response, vk, spk);
                if (incoming.length > 0) {
                    console.log("✓ Chunk " + (index + 1) + " Found " + incoming.length + " incoming transaction(s)");
                    all_incoming.push(...incoming);
                    if (render_incoming_xmr(all_incoming, api_data)) {
                        config.scan.beat = 0;
                        return;
                    }
                }
                const existing_set = glob_let.xmr_indexed.mempool,
                    updated_set = add_unique_items(existing_set, current_chunk);
                glob_let.xmr_indexed.mempool = updated_set;
                sync_xmr_blocks();
                // Success - move to next chunk
                process_chunks_sequentially(api_data, chunks, vk, spk, config, index + 1, all_incoming, 0);
            } else {
                // Invalid response - treat as error
                console.warn("⚠ Chunk " + (index + 1) + ": Invalid response format");
                handle_chunk_error(api_data, chunks, vk, spk, config, index, all_incoming, retry_count, {
                    "error": "Invalid response format"
                });
            }

        }).fail(function(xhr, stat, err) {
            console.error("✗ Chunk " + (index + 1) + " failed:", stat, err);
            handle_chunk_error(api_data, chunks, vk, spk, config, index, all_incoming, retry_count, {
                xhr,
                stat,
                err
            });
        });
    }, wait_time);
}

// Manages errors during chunk processing, including retries and skipping.
function handle_chunk_error(api_data, chunks, vk, spk, config, index, all_incoming, retry_count, error_info) {
    // Check if we should retry
    if (retry_count < config.max_retries) {
        console.log("↻ Retrying chunk " + (index + 1) + " in " + config.retry_delay_ms + " ms...");
        setTimeout(() => {
            process_chunks_sequentially(api_data, chunks, vk, spk, config, index, all_incoming, retry_count + 1);
        }, config.retry_delay_ms);

    } else {
        // Max retries reached - skip this chunk and continue
        console.error("✗ Chunk " + (index + 1) + " failed after " + config.max_retries + " retries. Skipping...");
        console.error("Error details:", error_info);
        // Continue with next chunk
        process_chunks_sequentially(api_data, chunks, vk, spk, config, index + 1, all_incoming, 0);
    }
}

// Marks a block as indexed only after all of its transactions have been checked.
function sync_xmr_blocks() {
    const indexed = glob_let.xmr_indexed,
        done = new Set(indexed.mempool);
    $.each(indexed.pending, function(height, hashes) {
        if (hashes.every(hash => done.has(hash))) {
            indexed.blocks = add_unique_items(indexed.blocks, [Number(height)]);
            delete indexed.pending[height];
        }
    });
}

// Renders and handles verified incoming Monero transactions. Returns true when a matching transaction was found.
function render_incoming_xmr(all_incoming, api_data) {
    const conf = q_obj(request, "set_confirmations") || 0,
        incoming_count = all_incoming.length,
        request_ts = request.rq_init - 10000; // 10 second compensation
    let handled = false;
    $.each(all_incoming, function(i, tx) {
        console.log("Processing incoming transaction " + ((i + 1) / incoming_count));
        const txdat = xmr_tx_data(tx, conf);
        if (!(txdat.ccval && txdat.transactiontime > request_ts)) {
            return;
        }
        const tx_exists = get_requestli("txhash", txdat.txhash); // scan pending xmr tx's to prevent duplicates
        if (tx_exists.length) {
            if (glob_let.post_scan) { // close dialog if post scan
                cancel_post_scan();
            }
            handled = true;
            return false;
        }
        if (validate_monero_payment_id(request, txdat)) { // match xmr payment_id if set
            if (glob_let.post_scan) { // reopen dialog if post scan
                glob_const.html.addClass("blurmain_payment");
                glob_const.paymentpopup.addClass("active");
                closeloader();
            }
            stop_monitors(request.address);
            setTimeout(() => {
                start_transaction_monitor(txdat, api_data);
            }, 1000);
            handled = true;
            return false;
        }
    });
    return handled;
}

// Scans through transactions to find and verify outputs belonging to the user's view and spend keys.
function filter_incoming_transactions(rpc_data, view_key, spend_pubkey) {
    const incoming_txs = [];
    rpc_data.txs.forEach((tx_data, idx) => {
        const tx_hex = tx_data.as_hex || tx_data.pruned_as_hex;
        if (tx_hex) {
            try {
                const tx_json = parse_xmr_tx_hex(tx_hex),
                    rct = tx_json.rct_signatures;
                if (rct) {
                    // Read tx pubkeys by tag: field order in extra is not fixed by consensus
                    const extra_fields = parse_xmr_extra(tx_json.extra || []),
                        tx_pub_key = extra_fields.pub_keys[0];
                    if (!tx_pub_key) {
                        return;
                    }
                    const a_scalar = ed_bytes_to_number_le(hex_to_bytes(view_key)),
                        b_point = EdPoint.fromHex(spend_pubkey), // Spend public key point
                        prefix_bytes_tag = str_to_bin("view_tag"),
                        derive_secret = (pub_key_hex) => {
                            try {
                                return point_to_monero_hex(EdPoint.fromHex(pub_key_hex).multiply(a_scalar).multiply(8n));
                            } catch (e) {
                                return null; // not a valid curve point
                            }
                        },
                        // Shared secrets from the main tx pubkey(s): one scalar mult per key, usually one
                        main_secrets = extra_fields.pub_keys.map(derive_secret).filter(Boolean);
                    let outputs = [];
                    tx_json.vout.forEach((output, output_index) => {
                        const view_tag = output.target?.tagged_key?.view_tag,
                            output_pubkey = output.target?.tagged_key?.key;
                        if (!view_tag || !output_pubkey) return;
                        // Txs that pay a subaddress use a per-output key (tag 0x04) for every output
                        const additional_key = extra_fields.additional_pub_keys[output_index],
                            additional_secret = additional_key ? derive_secret(additional_key) : null,
                            candidates = additional_secret ? main_secrets.concat(additional_secret) : main_secrets,
                            shared_secret_hex = candidates.find(secret => {
                                const secret_bytes = hex_to_bytes(secret),
                                    index_bytes = encode_varint(output_index);
                                // STEP 1: Check view tag (fast pre-check)
                                const computed_tag = fasthash(bytes_to_hex(concat_bytes(prefix_bytes_tag, secret_bytes, index_bytes))).slice(0, 2);
                                if (computed_tag !== view_tag) return false;
                                // STEP 2: Verify the output public key: P = hs(aR,i)G + B
                                const hs = ed_bytes_to_number_le(sc_reduce32(fasthash(bytes_to_hex(concat_bytes(secret_bytes, index_bytes)))));
                                return EdPoint.BASE.multiply(hs).add(b_point).toHex() === output_pubkey;
                            });
                        if (!shared_secret_hex) return; // This output is not ours
                        // Output is confirmed to be ours - decode amount with the secret that matched
                        const parse_amount = decode_rct_amount(rct, output_index, shared_secret_hex);
                        if (!parse_amount) {
                            console.warn("⚠ Output " + output_index + ": Could not decode amount");
                            return;
                        }
                        // Additional sanity check on amount
                        if (parse_amount <= 0n || parse_amount > 18446744073709551615n) {
                            console.warn("⚠ Output " + output_index + ": Invalid amount " + parse_amount);
                            return;
                        }
                        const amount = parse_amount.toString();
                        outputs.push({
                            output_index,
                            amount
                        });
                    });
                    if (outputs.length > 0) {
                        const fee = rct?.txnFee || 0,
                            tx_result = {
                                fee,
                                ...tx_data,
                                outputs
                            };
                        // Extract payment ID if present (encrypted with the main tx pubkey)
                        const payment_id_data = extract_xmr_payment_id(tx_json.extra, tx_pub_key, view_key);
                        if (payment_id_data) {
                            tx_result.payment_id = payment_id_data.payment_id;
                            tx_result.payment_id_type = payment_id_data.type;
                        }
                        incoming_txs.push(tx_result);
                    }
                }
            } catch (error) {
                console.error("✗ Error parsing transaction:", error.message);
            }
        }
    });
    return incoming_txs;
}

// Polls the Monero RPC for a specific transaction hash to confirm its details.
function poll_monero_rpc(rd, api_data, rdo) {
    const vk_object = rd.viewkey,
        txhash = rd.txhash,
        vk = vk_object.vk,
        spk = get_spend_pubkey_from_address(rd.address),
        api_rpc_url = api_data.url,
        proxy = api_rpc_url.includes(".onion") || glob_const.inframe;
    api_proxy({
        "api_url": api_rpc_url + "/get_transactions",
        proxy,
        "params": {
            "method": "POST",
            "data": {
                "txs_hashes": [txhash]
            },
            "headers": {
                "Content-Type": "application/json"
            }
        }
    }).done(function(response) {
        const rpc_result = br_result(response).result;
        let matched_tx = false;
        if (rpc_result && rpc_result.txs) {
            const incoming = filter_incoming_transactions(rpc_result, vk, spk),
                parsed_tx = incoming.length ? xmr_tx_data(incoming[0], rdo.setconfirmations) : false;
            if (parsed_tx && parsed_tx.txhash === txhash && parsed_tx.ccval) {
                matched_tx = parsed_tx;
                if (rdo.source === "requests") {
                    const tx_item = create_transaction_item(parsed_tx);
                    if (tx_item) {
                        const tx_list = rdo.transactionlist;
                        tx_list.append(tx_item.data(parsed_tx));
                    }
                }
            }
            process_scan_results(rd, api_data, rdo, matched_tx);
            return;
        }
        handle_scan_failure(null, rd, api_data, rdo);
    }).fail(scan_fail(rd, api_data, rdo)).always(function() {
        update_api_source(rdo, api_data);
    });
}

// Manages XMR mempool polling failures by attempting reconnection through fallback nodes
function handle_xmr_rpc_fails(api_data) {
    stop_monitors();
    const next_rpc = get_next_rpc("monero", api_data);
    if (next_rpc) {
        init_xmr_polling(next_rpc, true);
        return;
    }
    socket_info(api_data, false);
    request.monitored = false;
    br_offline(true);
    console.error("Socket error:", "unable to connect to " + api_data.url);
}

// Pure decision core for validate_confirmations.
function decide_confirmation_state(input) {
    if (input.tx_status === "canceled") {
        return {
            "transition": "canceled",
            "new_status": "canceled"
        };
    }
    // Below threshold and not instant/forced: caller does nothing further.
    if (!(input.confirmations >= input.current_confirms || input.is_instant || input.direct)) {
        return {
            "transition": "none",
            "new_status": "pending"
        };
    }
    if (input.amount_valid) {
        if (input.confirmations >= input.set_confirmations || input.is_instant === true) {
            const status = input.is_insufficient ? "pending" : "paid",
                pending = input.is_insufficient ? "scanning" : "polling";
            return {
                "transition": "paid",
                "new_status": status,
                "request_status": status,
                "request_pending": pending,
                "is_incoming": input.request_type === "incoming"
            };
        }
        // Amount valid but not enough confirmations yet → broadcast/pending.
        // Lightning already-pending is a no-write case (handled by caller).
        const skip_write = input.ln && input.request_status === "pending";
        return {
            "transition": "pending",
            "new_status": "pending",
            "request_status": "pending",
            "request_pending": "polling",
            "skip_write": skip_write
        };
    }
    // Amount short.
    if (!input.exact_match) {
        return {
            "transition": "insufficient",
            "new_status": "insufficient",
            "request_status": "insufficient",
            "request_pending": "scanning"
        };
    }
    // Exact-match mode, amount short: no status change, just the funk sound.
    return {
        "transition": "noop",
        "new_status": "pending"
    };
}

// Updates UI and payment status based on transaction confirmation count
function validate_confirmations(tx_data, direct, ln) {
    const crypto_symbol = tx_data.ccsymbol;
    if (crypto_symbol) {
        let new_status = "pending";
        closeloader();
        clear_dialog_timeout();
        if (tx_data && tx_data.ccval) {
            const payment = request.payment,
                payment_dialog = $("#paymentdialogbox"),
                status_panel = payment_dialog.find(".brstatuspanel"),
                status_header = status_panel.find("h2"),
                tx_status = tx_data.status;
            if (tx_status && tx_status === "canceled") { // Lightning
                status_header.html("<span class='icon-blocked'></span>" + tl("invoicecanceled"));
                payment_dialog.attr("data-status", "canceled");
                update_request({
                    "requestid": request.requestid,
                    "status": "canceled",
                    "confirmations": 0
                }, true);
                notify(tl("invoicecanceled"), 500000);
                force_close_socket();
                return "canceled";
            }
            const set_confirmations = tx_data.setconfirmations ? parseInt(tx_data.setconfirmations, 10) : 0,
                confirm_text = set_confirmations ? set_confirmations.toString() : "",
                confirm_box = status_panel.find("span.confbox"),
                confirm_span = confirm_box.find("span"),
                stored_confirms = parseFloat(confirm_span.attr("data-conf")),
                current_confirms = Number.isNaN(stored_confirms) ? 0 : stored_confirms,
                confirmations = tx_data.confirmations || 0,
                is_instant = tx_data.instant_lock; // Dashpay instant_lock (0-conf is handled by confirmations >= set_confirmations, i.e. 0 >= 0)
            status_panel.find("span#confnumber").text(confirm_text);
            if (confirmations >= current_confirms || is_instant || direct) {
                clear_recent_requests();
                br_remove_session("txstatus"); // remove cached historical exchange rates
                confirm_box.removeClass("blob");
                setTimeout(function() {
                    confirm_box.addClass("blob");
                    confirm_span.text(confirmations).attr("data-conf", confirmations);
                }, 500);
                const txhash = tx_data.txhash,
                    eth_layer2 = tx_data.eth_layer2,
                    amount_rel = $("#open_wallet").attr("data-rel"),
                    crypto_amount = amount_rel && amount_rel.length ? parseFloat(amount_rel) : 0,
                    received_utc = request.paymenttimestamp || tx_data.transactiontime,
                    received_crypto = tx_data.ccval,
                    received_formatted = parseFloat(received_crypto.toFixed(6)),
                    current_currency = request.uoa,
                    request_type = request.requesttype,
                    is_crypto = current_currency === crypto_symbol,
                    fiatvalue = is_crypto ? null : (received_formatted / parseFloat(get_crypto_xrate())) * parseFloat(get_xrate(current_currency)), // calculate fiat value from helper.xrates
                    fiat_rounded = is_crypto ? null : fiatvalue.toFixed(2),
                    received_amount = is_crypto ? received_crypto : fiat_rounded;
                // extend global request object
                $.extend(request, {
                    "received": true,
                    "inout": request_type,
                    "receivedamount": received_formatted,
                    fiatvalue,
                    txhash,
                    confirmations,
                    set_confirmations,
                    eth_layer2
                });
                // don't update time of payment
                if (!request.paymenttimestamp) {
                    request.paymenttimestamp = received_utc;
                }
                status_panel.find("span.paymentdate").html(fulldateformat(new Date(received_utc), langcode));
                if (!is_crypto) {
                    status_panel.find("span.receivedcrypto").text(received_formatted + " " + crypto_symbol);
                }
                status_panel.find("span.receivedfiat").text(" (" + received_amount + " " + current_currency + ")");
                const exact_match = helper.exact,
                    amount_valid = exact_match ? Math.abs(received_crypto - crypto_amount) < Math.max(5e-9, crypto_amount * 1e-12) : received_crypto >= (crypto_amount * (is_crypto ? 0.995 : 0.97)),
                    decision = decide_confirmation_state({
                        tx_status,
                        confirmations,
                        current_confirms,
                        set_confirmations,
                        is_instant,
                        direct,
                        amount_valid,
                        exact_match,
                        "is_insufficient": payment_dialog.hasClass("insufficient"),
                        ln,
                        "request_status": request.status,
                        request_type
                    });
                new_status = decision.new_status;
                if (decision.transition === "paid") {
                    force_close_socket();
                    play_audio("collect", payment);
                    const status_msg = decision.is_incoming ? tl("paymentsent") : tl("paymentreceived");
                    payment_dialog.addClass("transacting").attr("data-status", "paid");
                    status_header.text(status_msg);
                    request.status = decision.request_status,
                        request.pending = decision.request_pending;
                    save_payment_request(direct, ln);
                    $("span#ibstatus").fadeOut(500);
                    closenotify();
                    status_panel.find("#view_tx").attr("data-txhash", txhash);
                    return new_status;
                }
                if (decision.transition === "pending") {
                    if (!decision.skip_write) {
                        payment_dialog.addClass("transacting").attr("data-status", "pending");
                        const broadcast_msg = ln ? tl("waitingforpayment") : tl("txbroadcasted");
                        status_header.text(broadcast_msg);
                        request.status = decision.request_status,
                            request.pending = decision.request_pending;
                        save_payment_request(direct, ln);
                    }
                    status_panel.find("#view_tx").attr("data-txhash", txhash);
                    return new_status;
                }
                if (decision.transition === "insufficient") {
                    status_header.text(tl("insufficientamount"));
                    payment_dialog.addClass("transacting").attr("data-status", "insufficient");
                    request.status = decision.request_status,
                        request.pending = decision.request_pending;
                    save_payment_request(direct, ln);
                    status_panel.find("#view_tx").attr("data-txhash", txhash);
                }
                play_audio("funk");
            }
        }
        return new_status;
    }
    return false;
}

// Terminates all active polling intervals or a specific polling instance
function stop_monitors(ping_id) {
    if (ping_id) { // close this interval
        if (glob_let.pinging[ping_id]) {
            clearInterval(glob_let.pinging[ping_id]);
            delete glob_let.pinging[ping_id];
        }
        return;
    }
    if (!empty_obj(glob_let.pinging)) {
        $.each(glob_let.pinging, function(key, value) {
            clearInterval(value);
        });
        glob_let.pinging = {};
    }
}

// Removes completed payment request from local storage and updates UI state
function clear_recent_requests() {
    if (request) {
        const stored_requests = br_get_local("recent_requests");
        if (stored_requests) {
            try {
                const request_list = JSON.parse(stored_requests);
                if (request_list[request.payment]) {
                    delete request_list[request.payment];
                    br_set_local("recent_requests", request_list, true);
                    if (empty_obj(request_list)) {
                        toggle_rr(false);
                    }
                }
            } catch (error) {
                console.error("Error parsing recent requests:", error);
            }
        }
    }
}