// bip39 (All addresses / xpubs in this app are test addresses derived from the following testphrase, taken from https://github.com/bitcoinbook/bitcoinbook/blob/f8b883dcd4e3d1b9adf40fed59b7e898fbd9241f/ch05.asciidoc)
// 
// DEPENDENCY: This file requires assets/js/lib/bip39_utils.js for core BIP39/BIP32 functions
// Load order: sjcl.js → crypto_utils.js → bip39_utils.js → bip39.js
//
const bip39_const = {
    "test_phrase": bip39_utils_test_vectors.test_phrase, // random phrase used for test derive
    "expected_seed": bip39_utils_test_vectors.expected_seed, // expected seed used for test derive
    "expected_address": bip39_utils_test_vectors.expected_address, // expected addres used for test derive
    "c_derive": {
        "bitcoin": true,
        "litecoin": true,
        "dogecoin": true,
        "dash": true,
        "nano": true,
        "monero": true,
        "ethereum": true,
        "bitcoin-cash": true,
        "nimiq": true,
        "kaspa": true
    },
    "can_xpub": {
        "bitcoin": true,
        "litecoin": true,
        "dogecoin": true,
        "dash": true,
        "nano": false,
        "monero": false,
        "ethereum": true,
        "bitcoin-cash": true,
        "nimiq": false,
        "kaspa": true
    }
}

$(document).ready(function() {
    // ** Core Initialization & Setup: **
    test_bip39();

    // ** Seed Generation & Management: **
    make_seed();
    restore_seed();
    b39_input();
    restore_seed_verify();
    submit_disclaimer();

    // ** Seed Panel Navigation: **
    got_it();
    seed_back1();
    seed_back2();

    // ** Phrase Verification & Backup: **
    backup_continue();
    verify_words();
    continue_seed();
    skip_verify();

    // ** UI & Information Display: **
    block_phrase_copy();
    toggle_phrase_visibility();
    delete_phrase_trigger();
    phrase_info();
    phrase_coin_info();
    toggle_dpaths();
    test_derive_next();
    test_derive_prev();
    phrase_moreinfo();
    phrase_showxp();
});

// ** Core Initialization & Setup: **

// Validates BIP39 implementation, crypto support, and address derivation for multiple cryptocurrencies
function test_bip39() {
    // Test 1: Core BIP39 compatibility (includes crypto_api, bigint, secp256k1, seed, derivation)
    const bip39_results = Bip39Utils.test_bip39_compatibility();
    if (!bip39_results.compatible) {
        disable_bip39_support();
        const failed_coins = ["bitcoin", "litecoin", "dogecoin", "dash", "bitcoin-cash", "ethereum", "nano", "monero", "kaspa", "nimiq"];
        mark_coins(failed_coins, "no_derive");
        failed_coins.forEach(coin => {
            bip39_const.c_derive[coin] = false;
        });
        console.error("BIP39 core test failed:", bip39_results.errors);
        return;
    }

    // Test 2: AES encryption (app-specific test using app constants)
    if (!CryptoUtils.test_aes()) {
        disable_bip39_support();
        console.error("AES encryption test failed");
        return;
    }

    // Test 3: Coin-specific address format tests
    const coin_checks = [{
            "check": CryptoUtils.test_bech32,
            "coins": ["bitcoin", "litecoin"]
        },
        {
            "check": CryptoUtils.test_cashaddr,
            "coins": ["bitcoin-cash"]
        },
        {
            "check": CryptoUtils.test_keccak256,
            "coins": ["ethereum"]
        },
        {
            "check": nano_check,
            "coins": ["nano"]
        },
        {
            "check": xmr_check,
            "coins": ["monero"]
        },
        {
            "check": CryptoUtils.test_kaspa,
            "coins": ["kaspa"]
        },
        {
            "check": Bip39Utils.test_nimiq_derivation,
            "coins": ["nimiq"]
        }
    ];

    coin_checks.forEach(function({
        check,
        coins
    }) {
        if (check() === false) {
            mark_coins(coins, "no_derive");
            coins.forEach(coin => {
                bip39_const.c_derive[coin] = false;
            });
        }
    });

    // Test 4: Xpub derivation
    if (!bip39_results.xpub) {
        const xpub_failed = ["bitcoin", "litecoin", "dogecoin", "dash", "bitcoin-cash", "ethereum", "kaspa"];
        mark_coins(xpub_failed, "no_xpub");
        xpub_failed.forEach(coin => {
            bip39_const.can_xpub[coin] = false;
        });
    }

    // Test 5: Ethereum xpub (same as keccak256 test)
    if (!CryptoUtils.test_keccak256()) {
        mark_coins(["ethereum"], "no_xpub");
        bip39_const.can_xpub.ethereum = false;
    }
    const spark_support = test_spark_derivation();
    glob_const.spark_support = spark_support; // set spark support
}

// Marks interface as BIP39 incompatible and disables derivation testing
function disable_bip39_support() {
    glob_const.body.addClass("nobip");
    glob_let.test_derive = false;
}

// Marks specified cryptocurrencies in UI with a class (no_derive / no_xpub) after a 500ms DOM ready delay
function mark_coins(arr, class_name) {
    setTimeout(function() {
        arr.forEach(function(coin) {
            $("#" + coin + "_settings").addClass(class_name);
        });
    }, 500)
}

// Validates trial status by checking if timestamp in local storage is within 12-hour window
function is_trial() {
    const trial_timestamp = br_get_local("tp");
    if (trial_timestamp) {
        const trial_duration = 43200000;
        if ((now_utc() - parseFloat(trial_timestamp)) < trial_duration) {
            return true;
        }
    }
    return false;
}

// Reminder to write down secret phrase
// Enforces address usage limits based on trial status (2 max for trial, 0 for non-trial users)
function validate_trial_status() {
    if (glob_let.hasbip) {
        if (glob_let.bipv) {
            return true;
        }
        const active_addresses = filter_all_addressli("seedid", glob_let.bipid).filter(".used"),
            is_trial_active = is_trial();
        if (is_trial_active) {
            if (active_addresses.length > 1) {
                manage_bip32({
                    "type": "popup"
                });
            }
            if (active_addresses.length > 2) {
                return false;
            }
        } else {
            manage_bip32({
                "type": "popup"
            });
            if (active_addresses.length > 0) {
                return false;
            }
        }
    }
    return true;
}

// ** BIP39 Test Functions: **

// Validates Nano address derivation from seed
function nano_check() {
    try {
        return Bip39Utils.test_nano_derivation();
    } catch (e) {
        console.error("nano_check:", e.message);
        return false;
    }
}

// Validates Monero full chain: seed → spend key → view key → address
function xmr_check() {
    try {
        const spend_key = get_ssk(bip39_const.expected_seed, true);
        return XmrUtils.test_xmr_derivation(spend_key, glob_const.test_address.monero);
    } catch (e) {
        console.error("xmr_check:", e.message);
        return false;
    }
}

// ** Derivation Support Functions: **

// Returns derivation method ('xpub', 'seed', or false) based on currency's configuration
function check_derivations(coin) {
    if (glob_let.test_derive && bip39_const.c_derive[coin]) {
        const active_pubkey = active_xpub(coin);
        if (cxpub(coin) && active_pubkey) {
            return "xpub";
        }
        if (glob_let.hasbip) {
            return "seed";
        }
    }
    return false;
}

// Returns active xpub data if currency has selected xpub, false otherwise
function active_xpub(coin) {
    const pubkey_data = has_xpub(coin)
    return pubkey_data && pubkey_data.selected === true ? pubkey_data : false;
}

// Returns xpub configuration if currency has valid xpub, false otherwise
function has_xpub(coin) {
    const pubkey_config = is_xpub(coin);
    return pubkey_config && pubkey_config.key ? pubkey_config : false;
}

// Returns xpub data from currency settings if xpub is supported, false otherwise
function is_xpub(coin) {
    if (cxpub(coin)) {
        const xpub_settings = cs_node(coin, "Xpub", true);
        return xpub_settings || false;
    }
    return false;
}

// Returns boolean indicating if currency supports xpub functionality
function cxpub(coin) {
    return !!bip39_const.can_xpub[coin];
}

// Retrieves BIP32 configuration data from active xpub or coin settings
function get_bip32dat(coin) {
    const xpub_settings = cs_node(coin, "Xpub", true);
    if (xpub_settings && xpub_settings.active === true) {
        return xpub_settings;
    }
    const coin_config = get_coin_definition(coin);
    if (coin_config) {
        const xpub_config = q_obj(coin_config, "settings.Xpub");
        if (xpub_config && xpub_config.active) {
            return xpub_config;
        }
    }
    return false;
}

// Checks if currency has BIP32 support in its configuration
function has_bip32(coin) {
    const coin_config = get_coin_definition(coin);
    if (coin_config) {
        const has_xpub = q_obj(coin_config, "settings.Xpub.active");
        if (has_xpub) {
            return true;
        }
    }
    return false;
}

// ** Seed Generation & Management: **

// Handles UI interaction for generating new seed phrases
function make_seed() {
    $(document).on("click", "#option_makeseed", function() {
        const coin = $(this).attr("data-currency");
        if (glob_let.hasbip) {
            topnotify(tl("alreadyhavesecretphrase"));
            return;
        }
        canceldialog();
        manage_bip32({
            "type": coin,
            "edit": true
        });
    })
}

// Handles UI interaction for restoring existing seed phrases
function restore_seed() {
    $(document).on("click", "#rest_seed, .applist.pobox li.seedu .address .srcicon", function() {
        if (is_viewonly()) {
            show_view_only_error();
            return false;
        }
        if (glob_let.hasbip) {
            return false;
        }
        const confirm_restore = confirm(tl("resoresecretphrase") + "?");
        if (confirm_restore) {
            const seed_id = $(this).attr("data-seedid");
            canceloptions();
            canceldialog();
            bip39({
                "type": "restore",
                "edit": true,
                "seedid": seed_id
            });
            $("#seed_step2").addClass("restore");
            seed_nav(2);
            $("#bip39phrase").focus();
        }
    })
}

// restrict key inputs
function b39_input() {
    $(document).on("keydown", "#bip39phrase", function(e) {
        if (e.key === "Enter") {
            e.preventDefault();
            $(".submit_seedphrase").trigger("click");
            return;
        }
        if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
        if (!/^[a-z ]$/.test(e.key)) e.preventDefault();
    });
}

// Validates and processes seed phrase restoration attempts
function restore_seed_verify() {
    $(document).on("click", "#restore_seed", function() {
        const this_node = $(this),
            backup = this_node.hasClass("backup"),
            pk_recover = this_node.hasClass("pkreset");
        if (glob_let.hasbip && !backup && !pk_recover) {
            return false;
        }
        glob_let.phrasearray = null,
            glob_let.phraseverified = false;
        const input_phrase = get_mnemonic_phrase(),
            is_valid = check_phrase(input_phrase);
        if (is_valid === true) {
            const target_id = this_node.attr("data-seedid"),
                phrase_words = input_phrase.split(" "),
                current_id = get_seedid(phrase_words);
            if (target_id === current_id) {
                const seedsteps = $("#seed_steps");
                if (pk_recover) {
                    const callback = seedsteps.data("pkcb");
                    hide_seed_panel();
                    pk_reset({
                        "words": phrase_words,
                        callback
                    });
                    return;
                }
                if (backup) {
                    const ss_dat = seedsteps.data(),
                        dat = ss_dat.dat,
                        json_decrypt = aes_decode(dat, derive_backup_key(phrase_words)) || aes_decode(dat, JSON.stringify(phrase_words));
                    if (json_decrypt) {
                        const filename = ss_dat.filename,
                            pin_hash = get_setting("pinsettings", "pinhash"),
                            seed_data = {
                                "pid": current_id,
                                "pob": btoa(JSON.stringify(phrase_words))
                            },
                            meta = ss_dat.meta,
                            data = {
                                filename,
                                current_id,
                                seed_data,
                                phrase_words,
                                json_decrypt,
                                meta
                            };
                        if (pin_hash) {
                            data.pin_hash = pin_hash;
                            construct_add_seedobject(data);
                            return;
                        }
                        all_pinpanel({
                            "func": construct_add_seedobject,
                            "args": {
                                data
                            }
                        }, true, true);
                        return;
                    }
                }
                glob_let.phrasearray = phrase_words;
                glob_let.phraseverified = true;
                seedsteps.addClass("checked");
                complete_seed_setup();
                return;
            }
            shake($("#bip39phrase"));
            topnotify(tl("wrongsecretphrase"));
            return;
        }
        topnotify(is_valid);
    })
}

// Construct and add seedobject
function construct_add_seedobject(dat) {
    const data = dat.data || dat,
        pin_hash = data.pin_hash || get_setting("pinsettings", "pinhash"),
        meta = data.meta,
        current_id = data.current_id,
        seed_data = data.seed_data,
        phrase_words = data.phrase_words,
        json_decrypt = data.json_decrypt,
        seedobj = build_seedobject(btoa(JSON.stringify(seed_data)), current_id, pin_hash);
    // Add seedphrase to storage
    json_decrypt.bitrequest_bpdat = seedobj;
    glob_let.phrasearray = phrase_words;
    glob_let.phraseverified = true;
    cache_backup_key(phrase_words);
    continue_restore(json_decrypt, meta);
}

// The only producer of the at-rest bitrequest_bpdat shape
function build_seedobject(cb64, seedid, pin_hash) {
    if (!cb64 || !seedid || !pin_hash) return null;
    const enc_key = pin_to_encryption_key(pin_hash, seedid);
    return {
        "id": seedid,
        "dat": null,
        "datenc": {
            "id": seedid,
            "dat": aes_enc(JSON.stringify(cb64), enc_key)
        }
    };
}

// Generates 8-character seed identifier from word array using HMAC-SHA256
function get_seedid(words) {
    return hmacsha(btoa(JSON.stringify(words)), "sha256").slice(0, 8);
}

// Derives the one-way backup key from the seedphrase words
function derive_backup_key(words) {
    return hmacsha("bitrequest-backup:" + JSON.stringify(words), "sha256");
}

// Caches the backup key so backups don't need the seed unlocked
function cache_backup_key(words) {
    br_set_local("bk", {
        "id": get_seedid(words),
        "key": derive_backup_key(words)
    }, true);
}

// Returns the cached backup key when it belongs to the current seed
function cached_backup_key() {
    const bk = br_get_local("bk", true);
    return (bk && glob_let.bipid && bk.id === glob_let.bipid) ? bk.key : false;
}

// True when a backup can't be made without unlocking the seed
function backup_locked() {
    return pk_locked() && !cached_backup_key();
}

// Controls BIP32 wallet setup flow and disclaimer acceptance
function manage_bip32(dat) {
    if (glob_let.hasbip) {
        bip39(dat);
        return;
    }
    const dialog_data = get_default_object(dat, true),
        dialog_elements = [{
                "div": {
                    "class": "popform",
                    "content": [{
                        "div": {
                            "class": "inputwrap",
                            "content": "<p>" + tl("cannotbespend") + "</p>"
                        },
                    }]
                }
            },
            {
                "div": {
                    "id": "pk_confirm",
                    "class": "noselect",
                    "content": [{
                        "div": {
                            "id": "pk_confirmwrap",
                            "class": "cb_wrap",
                            "attr": {
                                "data-checked": "false"
                            },
                            "content": [{
                                "span": {
                                    "class": "checkbox"
                                }
                            }]
                        },
                        "span": {
                            "content": tl("understandandok")
                        }
                    }]
                }
            },
            {
                "input": {
                    "class": "submit",
                    "attr": {
                        "type": "submit",
                        "value": "ok"
                    }
                }
            }
        ],
        dialog_content = $(template_dialog({
            "id": "disclaimer_dialog",
            "icon": "icon-warning",
            "title": tl("disclaimer"),
            "elements": dialog_elements
        })).data(dialog_data);
    if ($("#option_makeseed").length) {
        canceldialog();
        setTimeout(function() {
            popdialog(dialog_content, "triggersubmit");
        }, 1000);
    } else {
        popdialog(dialog_content, "triggersubmit");
    }
}

// Processes disclaimer dialog submission and triggers BIP39 setup if confirmed
function submit_disclaimer() {
    $(document).on("click", "#disclaimer_dialog input.submit", function(e) {
        e.preventDefault();
        const dialog = $("#disclaimer_dialog"),
            dialog_data = dialog.data(),
            checkbox = dialog.find("#pk_confirmwrap"),
            is_confirmed = checkbox.data("checked");
        if (is_confirmed) {
            canceldialog();
            bip39(dialog_data);
        } else {
            popnotify("error", tl("consent"));
        }
    })
}

// Sets up BIP39 seed generation UI with steps for backup, verification, and restoration
function bip39(dat) {
    if (pk_locked() && !dat?.pkreset) { // never render a fresh seed over a locked passkey seed
        pk_gate({
            "func": bip39,
            "args": dat
        });
        return;
    }
    glob_let.phraseverified = false;
    const dialog_data = get_default_object(dat, true),
        saved_phrase = ls_phrase_obj(),
        can_edit = dialog_data?.edit,
        spark_init = dialog_data?.spark,
        dialog_type = dialog_data.type || null,
        is_restore = dialog_type === "restore" && can_edit === true,
        restore_bu = dialog_data?.restore,
        restore_bu_class = (is_restore && restore_bu) ? " backup" : (is_restore && dialog_data?.pkreset) ? " pkreset" : "",
        ui_state = (glob_let.hasbip === true) ? (glob_let.bipv === true) ? "bipsavedbu" : "bipsaved" : "nobip",
        nobip = ui_state === "nobip",
        current_step = nobip ? 1 : (ui_state === "bipsavedbu" ? 2 : 3),
        phrase_class = (nobip || is_restore) ? " showphrase" : " hidephrase",
        existing_seed = glob_let.hasbip ? (saved_phrase ? saved_phrase.pob.join(" ") : false) : false,
        seed_phrase = is_restore ? "" : existing_seed || generate_mnemonic(12),
        reminder_text = dialog_type === "restore" ? "<p>" + tl("overwritten") + "</p>" : "<p>" + tl("pleaseverify") + "</p>",
        verify_header = dialog_type === "restore" ? tl("verifycurrent") : tl("verifybackup"),
        save_prompt = is_restore ? tl("entersecretphrase") : tl("writedownsecretphrase"),
        verify_button = is_restore ? "<div id='restore_seed' class='button submit_seedphrase" + restore_bu_class + "' data-seedid='" + dialog_data.seedid + "'>" + tl("restorebttn") + "</div>" : "<div id='cfbu2' class='button submit_seedphrase'>" + tl("ivebackeditup") + "</div>",
        markup = $("<div id='seed_steps' class='panel" + current_step + "' data-goal='" + dialog_type + "' data-spark='" + spark_init + "'>\
        <div id='seed_step1' class='seed_step'>\
            <div class='ss_header'>\
                <div class='icon-cross ssnav'></div>\
            </div>\
            <div class='ss_content flex'>\
                <div class='ss_content_box'>\
                    <h2 style='color:#eeac57'>" + tl("important") + "</h2>\
                    <p><strong>" + tl("abouttobecome") + "</strong><br/>" + tl("inthenextscreen") + " <strong style='color:#eeac57'>" + tl("makesure") + "</strong></p>\
                    <p><strong>" + tl("ifyouloseyourdevice") + "</strong></p>\
                    <p class='p_warning' style='text-transform:uppercase'><strong>" + tl("ifyouloseyourphrase") + "</strong></p>\
                </div>\
            </div>\
            <div class='ss_footer'>\
                <div id='cfbu1' class='button'>" + tl("understand") + "</div>\
            </div>\
        </div>\
        <div id='seed_step2' class='seed_step'>\
            <div class='ss_header'>\
                <div class='icon-arrow-left2 ssnav'></div>\
                <div class='icon-cross ssnav'></div>\
            </div>\
            <div class='ss_content flex'>\
                <div id='phrase_cb' class='ss_content_box" + phrase_class + "'>\
                    <h2 id='showphrase'><span class='icon-eye-blocked eye linkcolor'></span><span class='icon-eye eye linkcolor'></span>" + tl("bip39_seedphrase") + ":</h2>\
                    <p>" + save_prompt + "</p>\
                    <div id='phrasewrap'>\
                        <div id='bip39phrase' contenteditable='" + can_edit + "' autocomplete='off' autocorrect='off' autocapitalize='off' spellcheck='false' lang='en' class='noselect'>" + seed_phrase + "</div>\
                        <div id='phrase_actions'>\
                            <div id='phrase_info' class='linkcolor' title='seed info'><span class='icon-info'></span></div>\
                        </div>\
                        <div id='phraseblur'></div>\
                    </div>\
                </div>\
            </div>\
            <div class='ss_footer'>" + verify_button + "</div>\
        </div>\
        <div id='seed_step3' class='seed_step'>\
            <div class='ss_header'>\
                <div class='icon-arrow-left2 ssnav'></div>\
            </div>\
            <div class='ss_content flex'>\
                <div class='ss_content_box'><h2>" + verify_header + "</h2><p id='reminder_seed_backup'>" + tl("congratulations") + "<br/></p>\
                <p id='gpp'>" + tl("withgreatpower") + "<br/><strong>" + tl("remember") + "</strong></p>" + reminder_text + "<div id='seed_verify_box'>\
                    </div>\
                    <div id='cfbu3_w'>\
                        <div id='cfbu3' class='button'>" + tl("idothislater") + "</div>\
                    </div>\
                </div>\
            </div>\
            <div class='ss_footer'>\
                <div id='continue_seed' class='button'>Continue</div>\
            </div>\
        </div>\
    </div>").data(dialog_data);
    // hasbip but no readable phrase = decrypt failed; refuse rather than fabricate a new seed
    if (glob_let.hasbip && !is_restore && !saved_phrase) {
        topnotify(tl("seederror"));
        return;
    }
    if (inj(ui_state)) return; // xss filter
    const sd_panel_class = is_restore ? "nobip" : ui_state;
    $("#sd_panel").html(markup).addClass(sd_panel_class);
    glob_const.body.addClass("seed_dialog");
    if (current_step === 3) {
        verify_phrase(seed_phrase.split(" "), 3);
    }
    prevent_screen_sleep();
}

// ** Seed Panel Navigation: **

// Advances seed generation process from step 1 to step 2
function got_it() {
    $(document).on("click", "#cfbu1", function() {
        seed_nav(2);
    })
}

// Navigates back from step 2 to step 1 in seed generation
function seed_back1() {
    $(document).on("click", "#seed_steps #seed_step2 .ss_header .icon-arrow-left2", function() {
        seed_nav(1);
    })
}

// Navigates back from step 3 to step 2 in seed generation
function seed_back2() {
    $(document).on("click", "#seed_steps #seed_step3 .ss_header .icon-arrow-left2, #seed_steps #seed_step3 #toseed", function() {
        seed_nav(2);
        $("#seed_step3").removeClass("delete verify");
    })
}

// Changes active panel in seed generation UI to specified step number
function seed_nav(step_num) {
    $("#seed_steps").attr("class", "panel" + step_num);
}

// Retrieves phrase object from global state or returns false
function ls_phrase_obj() {
    return glob_let.bipobj ? ls_phrase_obj_parsed(glob_let.bipobj) : false;
}

// Decodes and parses encrypted or plain phrase object from storage
function ls_phrase_obj_parsed(phrase_obj) {
    const encrypted_data = phrase_obj.datenc;
    let phrase_data = phrase_obj.dat;
    if (encrypted_data) {
        const decrypted = s_decode(encrypted_data),
            decoded_data = decrypted?.dat;
        if (decoded_data) {
            phrase_data = decoded_data;
        }
    }
    if (phrase_data) {
        const parsed_data = JSON.parse(atob(phrase_data));
        return {
            "pid": parsed_data.pid,
            "pob": JSON.parse(atob(parsed_data.pob))
        };
    }
    return false;
}

// Decrypts seed data using provided PIN and returns parsed object
function seed_decrypt(pin) {
    if (glob_let.bipobj) {
        const encrypted_data = glob_let.bipobj.datenc;
        if (encrypted_data) {
            const decrypted = s_decode(encrypted_data, pin),
                decoded_data = decrypted?.dat;
            if (decoded_data) {
                return JSON.parse(atob(decoded_data));
            }
        }
        const plain_data = glob_let.bipobj.dat;
        if (plain_data) {
            return JSON.parse(atob(plain_data));
        }
    }
    return false;
}

// ** Phrase Verification & Backup: **

// Validates phrase and triggers verification step in backup process
function backup_continue() {
    $(document).on("click", "#cfbu2", function() {
        glob_let.phrasearray = null,
            glob_let.phraseverified = false;
        const input_phrase = get_mnemonic_phrase(),
            is_valid = check_phrase(input_phrase);
        if (is_valid === true) {
            const phrase_words = input_phrase.split(" ");
            verify_phrase(phrase_words, 3);
            glob_let.phrasearray = phrase_words;
            $("#seed_steps").removeClass("checked");
            $("#seed_step3").addClass("verify");
            seed_nav(3);
            return;
        }
        topnotify(is_valid);
    })
}

// Validates seed phrase format, length, and BIP39 compatibility
function check_phrase(input_phrase) {
    const phrase_words = input_phrase.split(" "),
        word_count = phrase_words.length;
    if (word_count < 2) {
        return tl("emptyphrase");
    }
    if (word_count === 12) {
        if (validate_mnemonic(input_phrase) === false) {
            const invalid_word = find_invalid_word(phrase_words);
            if (invalid_word) {
                return tl("notinwordlist", {
                    "missing_word": invalid_word
                });
            }
            return tl("notbip39compatible");
        }
        return true;
    }
    return tl("mustbe12characters");
}

// Returns cleaned seed phrase text from DOM element
function get_mnemonic_phrase() {
    return clean_string($("#bip39phrase").text());
}

// Creates UI elements for verifying selected words from seed phrase
function verify_phrase(word_list, word_count) {
    const word_indices = word_list.map((word, i) => ({
            "word": word,
            "index": i + 1
        })),
        randomized_words = shuffle_array(word_indices),
        selected_words = randomized_words.slice(0, word_count),
        verify_box = $("#seed_verify_box");
    verify_box.html("");
    $.each(selected_words, function(i, word_data) {
        const word = word_data.word,
            word_num = word_data.index,
            focus_attr = (i === 0) ? " autofocus" : "",
            input_element = "<div class='checkword_box uncheck'><input type='text' placeholder='" + tl("word") + " #" + word_num + "' data-word='" + word + "'" + focus_attr + " autocorrect='off' autocapitalize='none'/><span class='icon-checkmark'></span></div>";
        verify_box.append(input_element);
    });
}

// Handles word verification input and triggers appropriate callbacks
function verify_words() {
    $(document).on("input", "#seed_verify_box input", function(e) {
        const input_field = $(this),
            word_box = input_field.closest(".checkword_box"),
            target_word = String(input_field.data("word")),
            input_value = input_field.val();
        if (input_value === target_word) {
            input_field.blur();
            word_box.removeClass("uncheck");
            const remaining_words = $("#seed_verify_box").find(".uncheck"),
                words_left = remaining_words.length;
            if (words_left > 0) {
                const next_input = remaining_words.first().find("input");
                setTimeout(function() {
                    next_input.focus().val("");
                }, 500);
                return;
            }
            const verification_step = $("#seed_step3");
            if (verification_step.hasClass("delete")) {
                const confirm_delete = confirm(tl("areyousuredfp"));
                if (confirm_delete) {
                    br_remove_local("bpdat");
                    br_remove_local("bk");
                    const init_data = br_get_local("init", true),
                        updated_init = get_default_object(init_data, true);
                    updated_init.bipv = "no";
                    delete updated_init.bipv;
                    br_set_local("init", updated_init, true);
                    glob_let.hasbip = false;
                    glob_let.bipv = false;
                    glob_let.bipid = false;
                    glob_let.bipobj = false;
                    pk_lock();
                    update_address_lists();
                    hide_seed_panel();
                    notify(tl("secretphrasedeleted"));
                }
                return;
            }
            if (verification_step.hasClass("replace")) {
                const confirm_restore = confirm(tl("restoresecretphrasefrombackup"));
                if (confirm_restore) {
                    const backup_data = $("#seed_steps").data().dat;
                    restore_callback(backup_data, true);
                }
                return;
            }
            glob_let.phraseverified = true;
            $("#seed_steps").addClass("checked");
            complete_seed_setup();
            return;
        }
        word_box.addClass("uncheck");
    });
}

// Updates UI and address lists after seed phrase changes
function update_address_lists() {
    $.each(glob_config.bitrequest_coin_data, function(i, coin_config) {
        const coin = coin_config.currency,
            bip32_settings = coin_config.settings.Xpub;
        if (bip32_settings.active) {
            const address_list = get_addresslist(coin);
            address_list.children(".adli").each(function(i) {
                const address_item = $(this);
                if (address_item.hasClass("seed")) {
                    const seed_id = address_item.data("seedid");
                    if (seed_id === glob_let.bipid) {
                        address_item.removeClass("seedu").addClass("seedv").attr("data-checked", "true").data("checked", true);
                    } else {
                        address_item.removeClass("seedv").addClass("seedu").attr("data-checked", "false").data("checked", false);
                    }
                }
            });
            save_addresses(coin, false);
            check_currency(coin);
        }
    });
}

// Handles continue button click in seed setup flow
function continue_seed() {
    $(document).on("click", "#continue_seed", function() {
        complete_seed_setup();
    })
}

// Shows warning dialog when skipping seed verification
function skip_verify() {
    $(document).on("click", "#cfbu3", function() {
        const warning_content = "<h2><span class='icon-warning' style='color:#B33A3A'></span>" + tl("continueatownrisk") + "</h2><p><strong>" + tl("ifyouloseyourdevice") + "</strong></p>";
        popdialog(warning_content, "complete_seed_setup");
    })
}

// Completes seed setup with PIN validation
function complete_seed_setup() {
    canceldialog();
    if (check_pin_enabled(true)) {
        seed_callback();
        return;
    }
    const pin_callback = {
            "func": seed_callback
        },
        pin_content = pinpanel("", pin_callback);
    showoptions(pin_content, "pin");
}

// Processes final seed setup steps and initializes derivation
function seed_callback() {
    if (!glob_let.hasbip) {
        const phrase_obj = phrase_object();
        notify("🎉 " + tl("congratulations") + " 🎉");
        const seed_id = phrase_obj.pid,
            seed_phrase = glob_let.phrasearray.join(" "),
            seed_steps = $("#seed_steps"),
            spark_init = seed_steps.attr("data-spark") === "true";
        if (spark_init) { // save spark settings and launch lightning request
            const seed_hex = mnemonic_to_seed(seed_phrase),
                key = fetch_spark_id(seed_hex);
            if (key) {
                const lightning_item = get_lightning_settings(),
                    lightning_data = lightning_item.data(),
                    services = lightning_data.services,
                    node_id = sha_sub(key, 10),
                    host = glob_const.spark_host,
                    selected = true,
                    selected_service = {
                        "imp": "spark",
                        node_id,
                        host,
                        key,
                        "name": host,
                        "proxy": true,
                        "lnurl": false,
                        "tor": false
                    };
                services.push(selected_service);
                lightning_item.data({
                    selected_service,
                    services,
                    selected
                });
                save_cc_settings("bitcoin", true);
                derive_all_init(seed_phrase, seed_id);
                openpage("?p=home", "home", "loadpage");
                const home_item = get_homeli("bitcoin");
                home_item.find(".rq_icon").trigger("click");
            } else {
                topnotify(tl("unable to generate spark invoice"));
                derive_all_init(seed_phrase, seed_id);
                hide_seed_panel();
            }
        } else {
            if (set_up()) {
                const existing_derivations = filter_all_addressli("seedid", seed_id);
                if (existing_derivations.length > 0) {
                    update_address_lists();
                }
                deactivate_xpubs();
                derive_all(seed_phrase, seed_id);
                save_currencies(true);
            } else {
                derive_all_init(seed_phrase, seed_id);
                openpage("?p=home", "home", "loadpage");
                const selected_coin = seed_steps.attr("data-goal"),
                    home_item = get_homeli(selected_coin);
                home_item.find(".rq_icon").trigger("click");
            }
        }
        encrypt_seed_data(phrase_obj);
        pk_offer();
    }
    if (glob_let.phraseverified === true) {
        // save as verified
        const init_data = br_get_local("init", true),
            updated_init = get_default_object(init_data, true);
        updated_init.bipv = "yes";
        br_set_local("init", updated_init, true);
        glob_let.bipv = true;
        topnotify(tl("seedphraseverified"));
    } else {
        notify(tl("backupasap"));
    }
    glob_let.phrasearray = null;
    hide_seed_panel();
}

// Construct phrase_object and set variables
function phrase_object() {
    const phrase_obj = {},
        seed_string = btoa(JSON.stringify(glob_let.phrasearray)),
        phrase_id = hmacsha(seed_string, "sha256").slice(0, 8),
        storage_data = {
            "id": phrase_id,
            "dat": null
        };
    phrase_obj.pid = phrase_id,
        phrase_obj.pob = seed_string,
        glob_let.bipobj = storage_data,
        glob_let.hasbip = true,
        glob_let.bipid = phrase_id;
    cache_backup_key(glob_let.phrasearray);
    br_set_local("tp", now_utc());
    return phrase_obj;
}

// Disables xpub settings across all supported cryptocurrencies
function deactivate_xpubs() {
    $.each(glob_config.bitrequest_coin_data, function(i, coin_config) {
        const bip32_settings = coin_config.settings.Xpub;
        if (bip32_settings.xpub === true) {
            const coin = coin_config.currency,
                xpub_list = cs_node(coin, "Xpub");
            if (xpub_list) {
                const xpub_switch = xpub_list.find(".switchpanel.custom");
                xpub_list.data("selected", false).find("p").text("false");
                xpub_switch.removeClass("true").addClass("false");
                save_cc_settings(coin);
            }
        }
    });
}

// Encrypts seed data using PIN-derived key
function encrypt_seed_data(data) {
    if (glob_let.hasbip && glob_let.test_derive && (data || !pk_mode())) {
        const pin_hash = get_setting("pinsettings", "pinhash");
        if (pin_hash) {
            let seed_data;
            if (data) {
                seed_data = data;
            } else {
                const decrypted_phrase = seed_decrypt();
                if (decrypted_phrase) {
                    seed_data = decrypted_phrase;
                }
            }
            if (seed_data) {
                const seed_obj = glob_let.bipobj,
                    encoded_seed = btoa(JSON.stringify(seed_data)),
                    seed_id = seed_obj.id,
                    enc_key = pin_to_encryption_key(pin_hash, seed_id),
                    encrypted_data = aes_enc(JSON.stringify(encoded_seed), enc_key);
                seed_obj.datenc = {
                    "id": seed_id,
                    "dat": encrypted_data
                };
                seed_obj.dat = null;
                br_set_local("bpdat", seed_obj, true);
                glob_let.bipobj = seed_obj;
                pk_lock();
            }
        }
    }
}

// Generates encryption key from PIN using wordlist mapping
function pin_to_encryption_key(pin, seed_id) {
    const pin_digits = pin.toString().split(""),
        weighted_values = pin_digits.map((digit, i) => {
            const digit_value = parseFloat(digit),
                safe_value = (digit_value === 0) ? 1 : digit_value;
            return safe_value * (i + 1);
        }),
        max_value = Math.max.apply(Math, weighted_values),
        word_mapping = weighted_values.map(value => {
            const word_index = Math.floor((value / max_value) * 2048);
            return wordlist[word_index - 1];
        });
    return hmacsha(word_mapping.join(" ") + seed_id, "sha256").slice(0, 32);
}

// ** Seed Passkey: **

// True when the stored seed is encrypted with a passkey
function pk_mode() {
    return Boolean(glob_let.bipobj?.datenc?.pk);
}

// True when a passkey seed exists but is not unlocked
function pk_locked() {
    return pk_mode() && !glob_let.pk_dek;
}

// Opens the seed for a single action, then wipes the data key
function pk_session(dek, callback) {
    glob_let.pk_dek = dek;
    glob_let.pk_busy = true; // hold backup syncs until the action is done
    try {
        callback?.func(callback.args);
        glob_let.pk_busy = false;
        if (glob_let.pk_sync_queued) {
            const auth_state = get_auth_status();
            if (auth_state.pass) {
                glob_let.pk_sync_queued = false;
                sync_drive_data(auth_state);
            }
        }
    } finally {
        glob_let.pk_busy = false;
        pk_lock();
    }
}

// Wipes the seed data key from memory
function pk_lock() {
    glob_let.pk_dek = null;
}

// Runs the callback when the passkey seed is open, otherwise asks for biometrics first
function pk_gate(callback) {
    if (!pk_mode() || glob_let.pk_dek) {
        callback.func(callback.args);
        return;
    }
    setTimeout(function() { // a PIN panel closes right after its callback returns
        showoptions(pk_panel(callback), "pin ontop");
        pk_try(false);
    }, 50);
}

// Always asks the PIN first, then biometrics for passkey seeds, for anything that shows secrets
function seed_gate(callback, show_top, pin_set) {
    all_pinpanel({
        "func": pk_after_pin,
        "args": callback
    }, show_top, pin_set);
}

// Continues after the PIN: biometrics for passkey seeds, otherwise the action plus a one time biometric offer
function pk_after_pin(callback) {
    if (pk_mode()) {
        pk_gate(callback);
        return;
    }
    callback.func(callback.args);
    pk_offer();
}

// All conditions for biometric seed encryption: Android touch device (iOS has no PRF yet), platform authenticator, secure context, real hostname
function pk_supported() {
    return Boolean(["Android", "android-app"].includes(detect_device_type()) && glob_const.supportsTouch && glob_let.pk_uvpaa === true && window.PublicKeyCredential && navigator.credentials && window.isSecureContext && window.location.hostname && !/^[\d.]+$|:/.test(window.location.hostname));
}

// Encodes bytes as base64
function pk_b64(bytes) {
    return btoa(String.fromCharCode.apply(null, bytes));
}

// Decodes base64 to bytes
function pk_bytes(b64) {
    return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

// True when the authenticator reports that the user was verified
function pk_uv(data) {
    return Boolean(data && (new Uint8Array(data)[32] & 4));
}

// Reads the 32 byte PRF output from a WebAuthn result, 0 when the authenticator has no PRF
function pk_prf_result(cred) {
    const first = cred?.getClientExtensionResults()?.prf?.results?.first;
    return first && first.byteLength === 32 ? new Uint8Array(first) : 0;
}

// Asks the platform authenticator for the PRF output of the enrolled passkey, false when cancelled
async function pk_prf(cid, salt) {
    try {
        const cred = await navigator.credentials.get({
            "publicKey": {
                "challenge": crypto.getRandomValues(uint_8array(32)),
                "rpId": window.location.hostname,
                "allowCredentials": [{
                    "type": "public-key",
                    "id": pk_bytes(cid)
                }],
                "userVerification": "required",
                "timeout": 60000,
                "extensions": {
                    "prf": {
                        "eval": {
                            "first": pk_bytes(salt)
                        }
                    }
                }
            }
        });
        return pk_uv(cred.response.authenticatorData) ? pk_prf_result(cred) : 0;
    } catch (e) {
        return false;
    }
}

// Unwraps the seed data key with biometrics, false when cancelled or failed
async function pk_unlock() {
    const pk = glob_let.bipobj?.datenc?.pk;
    if (!pk) {
        return false;
    }
    const prf = await pk_prf(pk.cid, pk.s);
    return prf ? pk_unwrap(pk, prf) : false;
}

// Moves a PIN encrypted seed to a passkey, the stored seed only changes after the passkey proved it can decrypt it
async function pk_upgrade() {
    const seed_obj = glob_let.bipobj,
        current = seed_obj?.datenc?.pk ? false : s_decode(seed_obj?.datenc);
    if (!pk_supported() || !current || current.id !== glob_let.bipid) {
        return "unsupported:state";
    }
    const salt = pk_b64(crypto.getRandomValues(uint_8array(32)));
    let cred;
    try {
        cred = await navigator.credentials.create({
            "publicKey": {
                "rp": {
                    "name": "Bitrequest",
                    "id": window.location.hostname
                },
                "user": {
                    "id": crypto.getRandomValues(uint_8array(16)),
                    "name": "Bitrequest biometrics",
                    "displayName": "Bitrequest biometrics"
                },
                "challenge": crypto.getRandomValues(uint_8array(32)),
                "pubKeyCredParams": [{
                    "type": "public-key",
                    "alg": -7
                }, {
                    "type": "public-key",
                    "alg": -257
                }],
                "authenticatorSelection": {
                    "residentKey": "preferred",
                    "userVerification": "required"
                },
                "timeout": 60000,
                "extensions": {
                    "prf": {
                        "eval": {
                            "first": pk_bytes(salt)
                        }
                    }
                }
            }
        });
    } catch (e) {
        return "cancel:create:" + (e?.name || "error");
    }
    const cid = pk_b64(new Uint8Array(cred.rawId)),
        created = pk_uv(cred.response.getAuthenticatorData?.()) ? pk_prf_result(cred) : 0,
        prf = created || await pk_prf(cid, salt);
    if (prf === 0) {
        return "unsupported:noprf";
    }
    if (!prf) {
        return "cancel:get";
    }
    const dek = pk_new_dek(),
        pk = {
            cid,
            "s": salt,
            "wk": pk_wrap(dek, prf)
        },
        sealed = pk_seal(current.dat, seed_obj.id, dek);
    if (!pk.wk || !sealed || pk_unwrap(pk, prf) !== dek || pk_decrypt(sealed, dek)?.dat !== current.dat) {
        return "unsupported:verify";
    }
    sealed.pk = pk;
    seed_obj.datenc = sealed;
    seed_obj.dat = null;
    delete seed_obj.pkd;
    br_set_local("bpdat", seed_obj, true);
    glob_let.bipobj = seed_obj;
    return created ? "ok:create" : "ok:get";
}

// Builds the biometric unlock panel
function pk_panel(callback) {
    return $("<div id='pkfloat' class='pkunlock'>\
        <p>" + tl("pkunlock") + "</p>\
        <div id='pkbio' class='button'>" + tl("pkbttn") + "</div>\
        <div class='pk_info'><span id='pkphrase' class='ref linkcolor'>" + tl("pklost") + "</span></div>\
    </div>").data("pkcb", callback);
}

// Runs the biometric prompt and continues the pending action on success
function pk_try(manual) {
    const panel = $("#pkfloat"),
        callback = panel.data("pkcb");
    pk_unlock().then(function(dek) {
        if (!$.contains(document.documentElement, panel[0])) { // panel was dismissed meanwhile
            return;
        }
        if (!dek) {
            if (manual) {
                topnotify(tl("biofailed"));
            }
            return;
        }
        canceloptions(true);
        pk_session(dek, callback);
    });
}

// Offers biometrics for a PIN seed, force ignores an earlier decline
function pk_offer(force) {
    const seed_obj = glob_let.bipobj;
    if (!glob_let.hasbip || !seed_obj || pk_mode() || (seed_obj.pkd && !force) || (glob_let.pk_offered && !force) || !pk_supported()) {
        return;
    }
    glob_let.pk_offered = true;
    setTimeout(function() {
        if ($("#optionspop").hasClass("active")) { // never replace a dialog the user is working in
            return;
        }
        showoptions($("<div id='pkfloat' class='pkoffer'>\
            <p>" + tl("pkoffertitle") + "</p>\
            <div class='pk_info'>" + tl("pkofferinfo") + "</div>\
            <div id='pkenable' class='button'>" + tl("pkenable") + "</div>\
            <div class='pk_info'><span id='pklater' class='ref linkcolor'>" + tl("pklater") + "</span></div>\
        </div>"), "pin ontop");
    }, 800);
}

// Stores that the biometric offer is not wanted
function pk_decline() {
    if (glob_let.bipobj && !pk_mode()) {
        glob_let.bipobj.pkd = 1;
        br_set_local("bpdat", glob_let.bipobj, true);
    }
}

// Updates the biometrics status in the settings list
function pk_setting_refresh() {
    $("#biosettings p").text(tl(pk_mode() ? "bioon" : "biooff"));
}

// Builds the panel to turn biometrics off
function pk_off_panel() {
    return $("<div id='pkfloat' class='pkoff'>\
        <p>" + tl("biooffinfo") + "</p>\
        <div id='pkdisable' class='button'>" + tl("biodisable") + "</div>\
    </div>");
}

// Moves the unlocked passkey seed back to PIN encryption
function pk_disable() {
    if (!get_setting("pinsettings", "pinhash")) { // PIN encryption needs a PIN
        all_pinpanel({
            "func": pk_disable
        }, true, true);
        return;
    }
    if (pk_locked()) {
        pk_gate({
            "func": pk_disable
        });
        return;
    }
    const current = ls_phrase_obj();
    if (!current) {
        return;
    }
    encrypt_seed_data({
        "pid": current.pid,
        "pob": btoa(JSON.stringify(current.pob))
    });
    if (pk_mode()) {
        topnotify(tl("biofailed"));
        return;
    }
    glob_let.bipobj.pkd = 1;
    br_set_local("bpdat", glob_let.bipobj, true);
    pk_setting_refresh();
    topnotify(tl("biooffdone"));
}

// Opens the secret phrase restore panel to recover from a lost passkey
function pk_lost() {
    const callback = $("#pkfloat").data("pkcb");
    canceloptions(true);
    bip39({
        "type": "restore",
        "edit": true,
        "pkreset": true,
        "seedid": glob_let.bipid,
        "pkcb": callback
    });
    $("#sd_panel").addClass("sp_top");
    $("#seed_step2").addClass("restore");
    seed_nav(2);
    $("#bip39phrase").focus();
}

// Re-encrypts the verified secret phrase with the PIN and continues the pending action
function pk_reset(args) {
    if (!get_setting("pinsettings", "pinhash")) {
        all_pinpanel({
            "func": pk_reset,
            args
        }, true, true);
        return;
    }
    encrypt_seed_data({
        "pid": glob_let.bipid,
        "pob": btoa(JSON.stringify(args.words))
    });
    pk_setting_refresh();
    if (args.callback) {
        args.callback.func(args.callback.args);
    }
}

// Click handlers for the biometric panels
function pk_events() {
    if (window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable) {
        PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(function(available) {
            glob_let.pk_uvpaa = available;
            pk_offer();
        }).catch(function() {
            glob_let.pk_uvpaa = false;
        });
    }
    $(document).on("click", "#biosettings", function() {
        if (!glob_let.hasbip) {
            topnotify(tl("bioneedsseed"));
            return;
        }
        if (pk_mode()) {
            showoptions(pk_off_panel(), "pin ontop");
            return;
        }
        if (!pk_supported()) {
            topnotify(tl("bionotsupported"));
            return;
        }
        all_pinpanel({
            "func": pk_offer,
            "args": true
        }, true, true);
    });
    $(document).on("click", "#pkdisable", function() {
        canceloptions(true);
        pk_disable();
    });
    $(document).on("click", "#pkbio", function() {
        pk_try(true);
    });
    $(document).on("click", "#pkphrase", pk_lost);
    $(document).on("click", "#pkenable", function() {
        pk_upgrade().then(function(result) {
            canceloptions(true);
            pk_setting_refresh();
            if (result.indexOf("ok") === 0) {
                topnotify(tl("biosaved"));
                return;
            }
            const unsupported = result.indexOf("unsupported") === 0;
            if (unsupported) {
                pk_decline();
            }
            topnotify(tl(unsupported ? "bionotsupported" : "biofailed") + " (" + result + ")");
        });
    });
    $(document).on("click", "#pklater", function() {
        canceloptions(true);
    });
}

// Builds the seed-wallet download list markup for a coin
function build_wallet_list(wallet_data) {
    let wallet_list = "";
    if (wallet_data) {
        const device_platform = get_platform(detect_device_type()),
            store_icon = platform_icon(device_platform),
            store_badge = store_icon ? "<img src='" + store_icon + "'/>" : "<span class='icon-download'></span> ",
            wallet_configs = wallet_data.wallets;
        $.each(wallet_configs, function(key, wallet_config) {
            const platform_url = wallet_config[device_platform];
            if (platform_url && wallet_config.seed === true) {
                const wallet_name = wallet_config.name,
                    wallet_site = wallet_config.website,
                    wallet_logo = get_aws_icon_url(wallet_name);
                wallet_list += "<li><a href='" + wallet_site + "' target='_blank' class='exit app_dll'>" + wallet_logo + wallet_name +
                    "</a><a href='" + platform_url + "' target='_blank' class='exit store_tag'>" + store_badge + "</a></li>";
            }
        });
    }
    return wallet_list;
}

// ** Key Derivation Core: **

// Creates extended private and public keys from key object
function br_ext_keys(key_data, coin) {
    const ext_keys = {},
        ext_payload = br_b58c_x_payload(key_data, coin),
        private_key = key_data.key;
    ext_keys.ext_key = b58check_encode(ext_payload);
    if (key_data.xpub === false) {
        const public_key = get_publickey(private_key),
            pub_data = {
                "chaincode": key_data.chaincode,
                "purpose": key_data.purpose,
                "childnumber": key_data.childnumber,
                "depth": key_data.depth,
                "fingerprint": key_data.fingerprint,
                "xpub": true,
                "key": public_key
            },
            pub_payload = br_b58c_x_payload(pub_data, coin),
            ext_pubkey = b58check_encode(pub_payload);
        ext_keys.ext_pub = ext_pubkey;
    }
    return ext_keys;
}

// Builds xpub object containing key, id and prefix
function br_xpub_obj(coin, root_path, chain_code, key) {
    const derive_params = {
            "dpath": root_path.slice(0, -3),
            "key": key,
            "cc": chain_code
        },
        derived_keys = derive_x(derive_params),
        extended_keys = br_ext_keys(derived_keys, coin),
        xpub_key = extended_keys.ext_pub,
        xpub_id = hmacsha(xpub_key, "sha256").slice(0, 8);
    return {
        "xpub": xpub_key,
        "xpubid": xpub_id,
        "prefix": xpub_key.slice(0, 4)
    };
}

// Creates Base58Check payload for extended key encoding
function br_b58c_x_payload(key_data, coin) {
    const xpub_config = get_bip32dat(coin);
    if (!xpub_config) {
        return false;
    }
    const z_public = key_data.purpose === "84'" ? xpub_config.prefix.pubz : xpub_config.prefix.pubx,
        is_public = key_data.xpub === true,
        version = is_public ? z_public : xpub_config.prefix.privx,
        version_hex = str_pad(dec_to_hex(version), 8),
        depth = key_data.depth ? str_pad(key_data.depth, 2) : "00",
        fingerprint = key_data.fingerprint || "00000000",
        child_num = key_data.childnumber ? str_pad(key_data.childnumber, 8) : "00000000",
        chain_code = key_data.chaincode,
        key_prefix = is_public ? "" : "00",
        key_hex = key_data.key;
    if (version && key_hex && chain_code) {
        return version_hex + depth + fingerprint + child_num + chain_code + key_prefix + key_hex;
    }
    return false;
}

// Formats keys into currency-specific address formats
function br_format_keys(seed, key_data, bip32_config, index, coin) {
    // App-specific coins first
    if (seed) {
        if (coin === "nano") {
            return derive_nano_account(seed, index);
        }
        if (coin === "nimiq") {
            return derive_nimiq_account(seed, index);
        }
        if (coin === "monero") {
            const spend_key = get_ssk(seed, true),
                xmr_keys = xmr_getpubs(spend_key, index);
            return {
                "index": index,
                "address": xmr_keys.address,
                "vk": xmr_keys.svk
            };
        }
    }
    return format_keys(seed, key_data, bip32_config, index, coin);
}

// Gets xpub prefix for given currency
function xpub_prefix(coin) {
    const root_key = get_rootkey(bip39_const.expected_seed),
        derive_params = {
            "dpath": "m/0",
            "key": root_key.slice(0, 64),
            "cc": root_key.slice(64)
        },
        derived_keys = derive_x(derive_params),
        extended_keys = br_ext_keys(derived_keys, coin);
    return extended_keys.ext_pub.slice(0, 4);
}

// ** Address Generation: **

// Derives and adds new address for specified currency
function derive_new_address(coin, extra) {
    if (derive_blocked(coin)) { // unlock first, then derive
        pk_gate({
            "func": function() {
                derive_new_address(coin, extra);
            }
        });
        return false;
    }
    const derived_data = derive_data(coin, extra);
    if (derived_data) {
        derive_add_address(coin, derived_data);
        return true;
    }
    return false;
}

// True when deriving this coin needs the seed but the passkey seed is locked
function derive_blocked(coin) {
    return pk_locked() && glob_let.test_derive === true && Boolean(bip39_const.c_derive[coin]) && Boolean(get_bip32dat(coin)) && !active_xpub(coin);
}

// Returns highest derivation index from address list
function get_latest_index(address_list) {
    const indices = dom_to_array(address_list, "derive_index");
    return Math.max.apply(Math, indices);
}

// Extracts key and chaincode from seed phrase
function key_cc() {
    const seed_obj = ls_phrase_obj();
    if (seed_obj) {
        const seed_id = seed_obj.pid,
            phrase = seed_obj.pob.join(" "),
            seed_hex = mnemonic_to_seed(phrase),
            root_key = get_rootkey(seed_hex),
            master_key = root_key.slice(0, 64),
            chain_code = root_key.slice(64);
        return {
            "key": master_key,
            "cc": chain_code,
            "seed": seed_hex,
            "seedid": seed_id
        };
    }
    return false;
}

// Sets initial account settings and derives addresses for all currencies
function derive_all_init(phrase, seed_id, extra) {
    derive_all(phrase, seed_id, extra);
    save_settings();
    // On app initiation
    save_currencies(true, true);
}

// Derives addresses for all supported coins from master seed
function derive_all(phrase, seed_id, extra) {
    const seed_hex = mnemonic_to_seed(phrase),
        root_key = get_rootkey(seed_hex),
        master_key = root_key.slice(0, 64),
        chain_code = root_key.slice(64);
    $.each(glob_config.bitrequest_coin_data, function(i, coin_config) {
        const coin = coin_config.currency,
            coin_data = coin_config.data,
            bip32_settings = coin_config.settings.Xpub;
        if (bip32_settings.active && bip39_const.c_derive[coin]) {
            const key_data = {
                "seed": seed_hex,
                "key": master_key,
                "cc": chain_code,
                "seedid": seed_id
            }
            const derived_address = derive_obj("seed", key_data, coin_data, bip32_settings, extra);
            if (derived_address) {
                derive_add_address(coin, derived_address);
            }
        }
    });
}

// Adds derived address to UI and saves to storage
function derive_add_address(coin, address_data) {
    append_address(coin, address_data);
    save_addresses(coin, true);
    const currency_item = get_currencyli(coin),
        home_item = get_homeli(coin);
    currency_item.attr("data-checked", "true").data("checked", true);
    home_item.removeClass("hide");
}

// Gets derivation data for currency based on xpub or seed
function derive_data(coin, extra) {
    if (glob_let.test_derive === true && bip39_const.c_derive[coin]) {
        const coin_data = get_coin_config(coin),
            bip32_settings = get_bip32dat(coin),
            active_pubkey = active_xpub(coin);
        if (bip32_settings) {
            if (active_pubkey) {
                const xpub_key = active_pubkey.key,
                    xpub_id = active_pubkey.key_id,
                    key_data = key_cc_xpub(xpub_key);
                key_data.seedid = xpub_id;
                const derived_address = derive_obj("xpub", key_data, coin_data, bip32_settings, extra);
                if (derived_address) {
                    return derived_address;
                }
            } else {
                const key_data = key_cc();
                if (key_data) {
                    const derived_address = derive_obj("seed", key_data, coin_data, bip32_settings, extra);
                    if (derived_address) {
                        return derived_address;
                    }
                }
            }
        }
    }
    return false;
}

// Creates address object with derivation path and key data
function derive_obj(key_source, key_data, coin_data, bip32_settings, add) {
    const seed_hex = key_data.seed,
        seed_id = key_data.seedid,
        master_key = key_data.key,
        chain_code = key_data.cc,
        version_bytes = key_data.version,
        coin = coin_data.currency,
        id_key = key_source + "id",
        root_path = bip32_settings.root_path,
        purpose = root_path.split("/")[1],
        address_list = get_addresslist(coin).children("li"),
        seed_items = filter_list(address_list, id_key, seed_id),
        derive_items = filter_list(seed_items, "purpose", purpose),
        unused_items = derive_items.not(".used"),
        has_pending = unused_items.length ? ch_pending(unused_items.first().data()) : false;
    if (!unused_items.length || has_pending === true || add) {
        const total_items = derive_items.length,
            latest_index = total_items ? get_latest_index(derive_items) : -1,
            next_index = Number.isFinite(latest_index) ? latest_index + 1 : total_items,
            base_path = key_source === "xpub" ? "M/0/" : (key_source === "seed" ? root_path : ""),
            full_path = base_path + next_index,
            derive_params = {
                "dpath": full_path,
                "key": master_key,
                "cc": chain_code,
                "vb": version_bytes
            },
            derived_keys = derive_x(derive_params),
            key_result = br_format_keys(seed_hex, derived_keys, bip32_settings, next_index, coin),
            address = key_result.address,
            coin_symbol = coin_data.ccsymbol,
            index_num = next_index || 0,
            seed_addresses = address_list.filter(".seed"),
            seed_ids = dom_to_array(seed_addresses, id_key),
            unique_count = count_unique_elements(seed_ids),
            label_index = $.inArray(seed_id, seed_ids) === -1 ? unique_count : unique_count - 1,
            alpha_prefixes = "abcdefghijklmnopqrstuvwxyz",
            label_prefix = alpha_prefixes.charAt(label_index),
            address_label = key_source + "_" + label_prefix + index_num,
            address_data = {
                "derive_index": next_index,
                "currency": coin,
                "address": address,
                "ccsymbol": coin_symbol,
                "cmcid": coin_data.cmcid,
                "erc20": false,
                "checked": true,
                "label": "",
                "a_id": address_label,
                "purpose": purpose
            },
            view_key = key_result.vk;
        if (view_key) {
            address_data.vk = view_key;
        }
        address_data[key_source + "id"] = seed_id;
        return address_data;
    }
    return false;
}

// ** UI & Information Display: **

// The seedphrase never touches the clipboard
function block_phrase_copy() {
    $(document).on("copy cut", "#bip39phrase", function(e) {
        e.preventDefault();
        play_audio("funk");
        notify(tl("writedownsecretphrase"));
    });
}

// Controls visibility toggling of mnemonic phrase
function toggle_phrase_visibility() {
    $(document).on("click", "#showphrase, #phrase_cb.hidephrase #phraseblur", function() {
        const phrase_container = $("#phrase_cb");
        if (phrase_container.hasClass("showphrase")) {
            phrase_container.removeClass("showphrase").addClass("hidephrase");
            return;
        }
        if (glob_let.hasbip) {
            if (glob_let.bipv) {
                reveal_mnemonic();
                return;
            }
            seed_gate({
                "func": reveal_mnemonic
            }, null, true)
            return;
        }
        reveal_mnemonic();
    })
}

// Updates UI to reveal mnemonic phrase
function reveal_mnemonic() {
    $("#phrase_cb").addClass("showphrase").removeClass("hidephrase");
}

// Initiates mnemonic phrase deletion process
function delete_phrase_trigger() {
    $(document).on("click", "#deletephrase", function() {
        const warning_exists = $("#dialogbody").find("#dseedwarning");
        if (warning_exists.length) {
            play_audio("funk");
            return;
        }
        const warning_content = "<h2 style='color:#B33A3A' id='dseedwarning'><span class='icon-warning'></span>" + tl("deletingyoursecretphrase") + "</h2><p><strong>" + tl("continuewithbackup") + "</strong></p>";
        popdialog(warning_content, "delete_phrase_verify");
    });
}

// Validates deletion intent with phrase verification
function delete_phrase_verify() {
    const confirm_delete = confirm(tl("verifycurrent") + "?");
    if (confirm_delete) {
        canceldialog();
        const input_phrase = get_mnemonic_phrase(),
            phrase_words = input_phrase.split(" ");
        verify_phrase(phrase_words, 4);
        $("#seed_steps").removeClass("checked");
        $("#seed_step3").addClass("delete");
        seed_nav(3);
    }
}

// Sets up phrase info dialog event listener
function phrase_info() {
    $(document).on("click", "#phrase_info", function() {
        if (glob_let.hasbip && $("#phrase_cb").hasClass("hidephrase")) { // reveal first, that is where the PIN is asked
            $("#showphrase").trigger("click");
            return;
        }
        phrase_info_pu(null);
    })
}

// Generates detailed mnemonic phrase analysis UI
function phrase_info_pu(selected_coin) {
    const phrase_obj = ls_phrase_obj(),
        saved_seed = (glob_let.hasbip === true && phrase_obj) ? phrase_obj.pob.join(" ") : false,
        input_phrase = saved_seed || get_mnemonic_phrase();
    if (input_phrase.length < 50) {
        return false;
    }
    const seed_hex = mnemonic_to_seed(input_phrase),
        root_key = get_rootkey(seed_hex),
        master_key = root_key.slice(0, 64),
        chain_code = root_key.slice(64),
        root_data = {
            "key": master_key,
            "cc": chain_code,
            "seed": seed_hex,
            "xpub": false
        },
        view_class = selected_coin ? "single" : "",
        coin_class = selected_coin ? "pd_" + selected_coin : "pd_bitcoin",
        seed_info = selected_coin ? "<li><strong>" + tl("source") + ": </strong> Seed</li>" :
        "<li><strong>BIP39 Seed: </strong><span class='adboxl adbox select' data-type='BIP39 Seed'>" + seed_hex + "</span></li>",
        coin_data = selected_coin ? get_coin_config(selected_coin) : null,
        coin_icon = selected_coin ? getcc_icon(coin_data.cmcid, coin_data.ccsymbol + "-" + selected_coin, coin_data.erc20) : "",
        header = selected_coin ? "<h2>" + coin_icon + " <span>" + selected_coin + " Key Derivation</span></h2>" : "",
        spark_support = glob_const.spark_support;
    let spark_span = "";
    if (spark_support) {
        const spark_keys = seed_to_spark_keys_and_address(seed_hex),
            id_privkey = spark_keys?.identity?.privkey,
            spark_address = spark_keys.spark_address;
        spark_span = "<li class='clearfix noline' style='margin:0;padding:0'><ul id='spark_box'><li class='clearfix pd_hide pd_bitcoin' data-currency='bitcoin' style='display:list-item'><strong>Spark: </strong><span id='show_vk' class='ref' data-vk='spark'>" + tl("show") + "</span><div id='pk_span' style='display: none;'><br><strong style='color:#8d8d8d'>⚡️ Identity private key</strong> <span class='adbox adboxl select' data-type='Identity private key'>" + id_privkey + "</span><br><br><strong style='color:#8d8d8d'>⚡️ Spark address</strong> <span class='adbox adboxl select' data-type='Spark address'>" + spark_address + "</span><div class='qrwrap flex spark_qr'><div class='qrcode' data-address='" + spark_address + "'></div><img src='" + c_icons("spark") + "' class='cmc_icon'></div></div></li></li>";
    }
    const delete_option = selected_coin ? "" : (glob_let.hasbip === true ? "<li class='clearfix'><div id='deletephrase' class='icon-bin'></div></li>" : ""),
        dialog_content = $("<div id='ad_info_wrap' class='" + view_class + "' data-class='" + coin_class + "'>" + header + "<ul>" +
            seed_info +
            "<li id='pi_li' class='noline'>\
            <div id='pi_icons'>\
            </div>\
        </li>\
        <li class='clearfix noline' style='margin:0;padding:0'>\
            <ul id='segw_box'>\
            </ul>\
        </li>\
        <li>\
            <div id='d_paths'>\
            </div>\
        </li>\
        <li id='xpub_box' class='clearfix noline'>\
        </li>" +
            spark_span +
            "<li>\
            <div id='bip_mi'><strong>" + tl("compatiblewallets") + ": </strong><span class='xpref ref'>" + tl("show") + "</span></div>\
            <div id='bip_mibox' class='clearfix drawer'>\
                <div id='supported_wallets'>\
                </div>\
            </div>\
        </li>" + delete_option +
            "</ul>\
    </div>").data(root_data);
    popdialog(dialog_content, "canceldialog");
    $.each(glob_config.bitrequest_coin_data, function(i, coin_config) {
        const coin = coin_config.currency,
            coin_symbol = coin_config.data.ccsymbol,
            wallet_data = coin_config.wallets,
            bip32_config = get_bip32dat(coin);
        if (bip32_config.active === true) {
            const derive_path = bip32_config.root_path,
                line_break = (coin === "nano") ? "<br/>" : " ",
                display_class = " pd_hide pd_" + coin;
            let xpub_key,
                derive_list = "",
                wallet_list = "",
                start_index = 0,
                derived_addresses = keypair_array(seed_hex, new Array(5), start_index, derive_path, bip32_config, master_key, chain_code, coin, undefined, br_format_keys);
            if (bip32_config.xpub) {
                const xpub_data = br_xpub_obj(coin, derive_path, chain_code, master_key);
                xpub_key = xpub_data.xpub;
            }
            $.each(derived_addresses, function(i, address_data) {
                const current_index = start_index + i;
                derive_list += "<li class='adbox der_li' data-index='" + current_index + "'><strong>" + derive_path + current_index +
                    "</strong> <span class='mspace'>" + line_break + address_data.address + "</span></li>";
            });
            wallet_list = build_wallet_list(wallet_data);
            const coin_id = coin_symbol + "-" + coin,
                coin_icon_src = c_icons(coin_id),
                icon_element = $("<img src='" + coin_icon_src + "' data-class='pd_" + coin + "'/>"),
                path_data = {
                    "bip32": bip32_config,
                    "currency": coin
                },
                monero_phrase = (coin === "monero") ? (is_viewonly()) ? false :
                secret_spend_key_to_words(get_ssk(seed_hex, true)) : false,
                monero_box = monero_phrase ? "<div><strong>XMR Seed words: </strong><br/><span class='adboxl adbox select' data-type='XMR Seed words'>" +
                monero_phrase + "</span></div>" : "",
                path_element = $("<div class='d_path" + display_class + "'>\
                <div class='d_path_header'><strong>" + tl("derivationpath") + ": </strong><span class='ref'>" + derive_path + "</span></div>" +
                    monero_box +
                    "<div class='d_path_body drawer clearfix'>\
                        <div class='td_bar'>\
                            <div class='td_next button'>" + tl("next") + "</div><div class='td_prev button'>" + tl("prev") + "</div>\
                        </div>\
                        <ul class='td_box'>" + derive_list + "</ul>\
                    </div>\
                </div>").data(path_data),
                wallet_element = $("<ul id='formbox_ul' class='clearfix" + display_class + "'>" + wallet_list + "</ul>");
            let xpub_element = "",
                segwit_element = "";
            if (xpub_key) {
                xpub_element = $("<div class='xpub_ib clearfix" + display_class + "' data-xpub='" + xpub_key + "'>\
                    <div class='show_xpub'><strong>Xpub: </strong><span class='xpref ref'>" + tl("show") + "</span></div>\
                        <div class='xp_span drawer'>\
                            <div class='qrwrap flex'>\
                                <div class='qrcode'></div><img src='" + coin_icon_src + "' class='cmc_icon'>\
                            </div>\
                            <p class='adbox adboxl select' data-type='Xpub'>" + xpub_key + "</p>\
                        </div>\
                    </div>");
                if (coin === "bitcoin" || coin === "litecoin") {
                    const has_segwit = derive_path.indexOf("m/84") > -1;
                    segwit_element = $("<li class='clearfix" + display_class + "' data-currency='" + coin +
                        "'><strong>SegWit:</strong><div class='toggle_segwit ait'>" + switch_panel(has_segwit, " custom") + "</div></li>");
                }
            }
            if (bip39_const.c_derive[coin]) {
                $("#pi_icons").append(icon_element);
                $("#d_paths").append(path_element);
                $("#xpub_box").append(xpub_element);
                $("#segw_box").append(segwit_element);
            }
            $("#supported_wallets").append(wallet_element);
            display_coin_info();
        }
    });
}

// Displays a list of compatible wallets for a given coin
function list_compatible_wallets(coin) {
    const dialog_content = $("<div id='ad_info_wrap' class='' data-class='pd_" + coin + "'><h2><span class='icon-warning' style='color:#B33A3A'/>" +
        tl("cannotsendfunds") + "</span></h2><ul>\
            <li class='noline'><strong style='color:#6a6a6a'>" + tl("importtosend") + "</strong></li>\
            <li id='pi_li' class='noline'>\
                <div id='pi_icons'>\
                </div>\
            </li>\
            <li>\
                <div id='bip_mibox' class='clearfix drawer' style='display:block'>\
                    <div id='supported_wallets'>\
                    </div>\
                </div>\
            </li>\
        </ul>\
    </div>");
    popdialog(dialog_content, "canceldialog");
    $.each(glob_config.bitrequest_coin_data, function(i, coin_config) {
        const coin = coin_config.currency,
            coin_symbol = coin_config.data.ccsymbol,
            wallet_data = coin_config.wallets,
            bip32_config = coin_config.settings.Xpub;
        if (bip32_config.active === true) {
            const wallet_list = build_wallet_list(wallet_data),
                coin_id = coin_symbol + "-" + coin,
                coin_icon_src = c_icons(coin_id),
                icon_element = $("<img src='" + coin_icon_src + "' data-class='pd_" + coin + "'/>"),
                wallet_element = $("<ul id='formbox_ul' class='clearfix pd_hide pd_" + coin + "'>" + wallet_list + "</ul>");
            $("#pi_icons").append(icon_element);
            $("#supported_wallets").append(wallet_element);
            display_coin_info();
        }
    });
}

// Handles coin icon click to show coin-specific info
function phrase_coin_info() {
    $(document).on("click", "#pi_icons img", function() {
        $("#ad_info_wrap").attr("data-class", $(this).attr("data-class"));
        display_coin_info();
    })
}

// Controls derivation path drawer visibility
function toggle_dpaths() {
    $(document).on("click", "#ad_info_wrap .d_path_header", function() {
        const path_drawer = $(".d_path_body");
        if (path_drawer.is(":visible")) {
            path_drawer.slideUp(200);
        } else {
            path_drawer.slideDown(200);
            $(".drawer").not(path_drawer).slideUp(200);
        }
        $(".xpref").text(tl("show"));
    })
}

// Updates UI to display selected coin's information
function display_coin_info() {
    const active_class = $("#ad_info_wrap").attr("data-class");
    $(".pd_hide").hide();
    $(".pd_hide." + active_class).show();
    $("#pi_icons img").removeClass("current");
    $("#pi_icons img[data-class='" + active_class + "']").addClass("current");
}

// Sets up next address derivation handler
function test_derive_next() {
    $(document).on("click", ".td_next", function() {
        derive_address_batch($(this));
    })
}

// Sets up previous address derivation handler
function test_derive_prev() {
    $(document).on("click", ".td_prev", function() {
        derive_address_batch($(this), true);
    })
}

// Derives next/previous set of addresses based on parameters
function derive_address_batch(trigger_element, is_prev) {
    const key_data = $("#ad_info_wrap").data(),
        path_container = trigger_element.closest(".d_path"),
        path_data = path_container.data(),
        coin = path_data.currency;
    if (bip39_const.c_derive[coin]) {
        const address_list = path_container.find(".td_box"),
            prev_button = path_container.find(".td_prev"),
            batch_size = 5,
            target_item = is_prev === true ? address_list.find(".der_li").first() : address_list.find(".der_li").last(),
            current_index = target_item.length ? parseInt(target_item.attr("data-index")) : 0,
            start_index = current_index === 0 ? 0 :
            is_prev === "replace" ? current_index - 4 :
            is_prev === true ? current_index - batch_size :
            current_index + 1;
        if (start_index > 1) {
            prev_button.show();
        } else {
            prev_button.hide();
        }
        const bip32_config = path_data.bip32,
            master_key = key_data.key,
            chain_code = key_data.cc,
            version = key_data.versionbytes,
            line_break = coin === "nano" ? "<br/>" : " ",
            derive_path = key_data.xpub === true ? "M/0/" : bip32_config.root_path,
            derived_addresses = keypair_array(key_data.seed, new Array(batch_size), start_index, derive_path, bip32_config, master_key, chain_code, coin, version, br_format_keys);
        address_list.html("");
        $.each(derived_addresses, function(i, address_data) {
            const current_index = start_index + i,
                address_item = "<li class='adbox der_li' data-index='" + current_index + "'><strong>" + derive_path + current_index +
                "</strong> " + line_break + "<span class='mspace'>" + address_data.address + "</span></li>";
            address_list.append(address_item);
        });
    }
}

// Controls visibility of additional wallet info section
function phrase_moreinfo() {
    $(document).on("click", "#bip_mi", function() {
        const info_button = $(this),
            toggle_text = info_button.find(".xpref"),
            info_drawer = $("#bip_mibox");
        if (info_drawer.is(":visible")) {
            toggle_text.text(tl("show"));
            info_drawer.slideUp(200);
        } else {
            toggle_text.text(tl("hide"));
            info_drawer.slideDown(200);
            $(".drawer").not(info_drawer).slideUp(200);
        }
        $(".xpref").not(toggle_text).text(tl("show"));
    })
}

// Controls xpub information visibility and QR code generation
function phrase_showxp() {
    $(document).on("click", ".show_xpub", function() {
        const xpub_container = $("#xpub_box"),
            xpub_items = xpub_container.find(".xpub_ib"),
            toggle_text = xpub_container.find(".xpref"),
            xpub_drawer = $(".xp_span");
        if (xpub_drawer.is(":visible")) {
            toggle_text.text(tl("show"));
            xpub_drawer.slideUp(200);
        } else {
            if (!xpub_container.hasClass("rendered")) {
                xpub_items.each(function() {
                    const item = $(this),
                        xpub_data = item.attr("data-xpub"),
                        qr_container = item.find(".qrcode");
                    qr_container.qrcode(xpub_data);
                });
                xpub_container.addClass("rendered");
            }
            toggle_text.text(tl("hide"));
            xpub_drawer.slideDown(200);
            $(".drawer").not(xpub_drawer).slideUp(200);
        }
        $(".xpref").not(toggle_text).text(tl("show"));
    })
}