$(document).ready(function() {
    // ** Core Authentication State Management: **
    validate_auth_state();

    // ** UI Authentication Flow: **
    init_google_login();

    // ** Backup & File Management: **
    handle_backup_dialog();
    init_backup_toggle();
    init_appdata_list();
    init_file_delete();
});

// ** Core Authentication State Management: **

// Validates and initializes authentication based on access key or global password
function validate_auth_state(ak) {
    if (ak) {
        get_oauth_credentials(ak);
        return;
    }
    const p = get_auth_status();
    if (p.pass) {
        glob_const.html.addClass("gdauth");
        return;
    }
    if (!p.active) {
        return;
    }
}

// Retrieves and validates current Google Drive authentication state
function get_auth_status() {
    const auth_state = {
            "token": false,
            "active": false,
            "expired": false,
            "pass": false
        },
        stored_token = get_access_token_data(),
        refresh_token = get_refresh_token(),
        can_refresh = refresh_token || "norefresh";
    if (stored_token) {
        const access_token = stored_token.access_token,
            elapsed_time = (now_utc() - stored_token.created) + 60000,
            expiry_time = stored_token.expires_in * 1000,
            is_expired = (elapsed_time > expiry_time),
            time_remaining = (expiry_time - elapsed_time),
            is_active = stored_token.active;
        if (access_token) {
            auth_state.token = access_token;
            auth_state.expires_in = time_remaining;
            if (is_expired) {
                auth_state.expired = can_refresh;
            }
            if (is_active) {
                auth_state.active = true;
            }
        }
        if (access_token && !is_expired && is_active) {
            glob_const.html.addClass("gdauth");
            auth_state.pass = true;
        } else {
            glob_const.html.removeClass("gdauth");
        }
    } else {
        auth_state.expired = can_refresh;
    }
    return auth_state;
}

// Retrieves and parses the access token data from local storage
function get_access_token_data() {
    const stored_token = br_get_local("dat", true);
    if (stored_token) {
        return stored_token;
    }
    return false;
}

// Retrieves and decodes the refresh token from local storage
function get_refresh_token() {
    const stored_refresh = br_get_local("rt", true);
    return stored_refresh ? stored_refresh.d : false;
}

// Sets authentication state to active in local storage
function set_auth_active() {
    const stored_token = get_access_token_data();
    if (stored_token) {
        stored_token.active = true;
        br_set_local("dat", stored_token, true);
    }
}

// Sets authentication state to inactive in local storage
function set_auth_inactive() {
    const stored_token = get_access_token_data();
    if (stored_token) {
        stored_token.active = false;
        br_set_local("dat", JSON.stringify(stored_token));
    }
}

// ** OAuth Flow & Token Management: **

// Determines appropriate login flow based on current authentication state
function start_auth_flow(auth_state) {
    if (glob_const.hostlocation === "local") {
        notify(tl("ganot"));
        return;
    }
    if (auth_state.expired) {
        handle_token_expiration(auth_state.expired, "gcb");
        return;
    }
    if (auth_state.active) {
        start_google_auth();
        return;
    }
    if (auth_state.token) {
        set_auth_active();
        handle_auth_success();
    }
}

// Makes API request to fetch OAuth credentials using an authorization code
function get_oauth_credentials(auth_code) {
    if (auth_code) {
        api_proxy({
            "custom": "fetch_creds",
            "api_url": "x", // dummy value, don't remove
            "proxy": true,
            "code": decodeURIComponent(auth_code),
            "redirect_uri": glob_const.redirect_uri,
            "grant_type": "authorization_code"
        }).done(function(response) {
            if (response) {
                const parsed_data = br_result(response);
                if (parsed_data) {
                    const auth_result = parsed_data.result;
                    if (auth_result) {
                        const error = auth_result.error;
                        if (error) {
                            const error_desc = auth_result.error_description,
                                error_msg = (error_desc) ? " || " + error_desc : "";
                            notify(error + error_msg);
                            return;
                        }
                        const access_token = auth_result.access_token;
                        if (access_token) {
                            const token_data = {
                                "created": now_utc(),
                                "active": true,
                                "access_token": access_token,
                                "expires_in": auth_result.expires_in
                            };
                            br_set_local("dat", JSON.stringify(token_data));
                            const refresh_token = auth_result.refresh_token;
                            if (refresh_token) {
                                const encoded_token = {
                                    "d": lnurl_encode("xz", refresh_token)
                                }
                                br_set_local("rt", JSON.stringify(encoded_token));
                            }
                            handle_auth_success();
                            if (set_up()) { // only show when logged in
                                trigger_restore();
                            }
                            setTimeout(function() {
                                history.pushState({
                                    "pagename": "settings"
                                }, "", glob_const.redirect_uri);
                            }, 5000);
                        }
                    }
                }
            }
        }).fail(function(error) {
            console.error("error", error);
        });
    }
}

// Requests new access token using a refresh token and updates local storage
function refresh_access_token(refresh_token, callback) {
    if (refresh_token) {
        api_proxy({
            "custom": "fetch_creds",
            "api_url": "x", // dummy value, don't remove
            "proxy": true,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token"
        }).done(function(response) {
            if (response) {
                const parsed_data = br_result(response);
                if (parsed_data) {
                    const auth_result = parsed_data.result;
                    if (auth_result) {
                        const error = auth_result.error;
                        if (error) {
                            const error_desc = auth_result.error_description,
                                error_msg = error_desc ? " || " + error_desc : "";
                            if (error === "invalid_grant" || error.code == 400 || error_msg.indexOf("expired") >= 0 || error_msg.indexOf("revoked") >= 0) {
                                br_remove_local("rt");
                                schedule_oauth_popup();
                                return;
                            }
                            notify((error.message ? error.message + " (" + error.code + ")" : error) + error_msg);
                            return;
                        }
                        const access_token = auth_result.access_token;
                        if (access_token) {
                            const token_data = {
                                "created": now_utc(),
                                "active": true,
                                "access_token": access_token,
                                "expires_in": auth_result.expires_in
                            };
                            br_set_local("dat", JSON.stringify(token_data));
                            handle_refresh_callback(callback);
                        }
                    }
                }
            }
        }).fail(function(error) {
            console.error("error", error);
            notify(tl("error"));
        });
    }
}

// Executes post-refresh callbacks and updates UI authentication state
function handle_refresh_callback(callback) {
    glob_const.html.addClass("gdauth");
    if (callback) {
        if (callback === "uad") {
            const pass_data = get_auth_status();
            if (pass_data.pass) {
                sync_drive_data(pass_data);
                return;
            }
        }
        if (callback === "gcb") {
            update_switch_panel();
        }
    }
}

// Handles token expiration by either triggering Google login or OAuth popup
function handle_token_expiration(expired, callback) {
    if (glob_const.hostlocation === "local") {
        return;
    }
    if (expired === "norefresh") {
        if (callback === "gcb") {
            start_google_auth();
            return;
        }
        schedule_oauth_popup(true);
        return;
    }
    refresh_access_token(lnurl_decode_c(expired), callback);
}

// ** UI Authentication Flow: **

// Renders and displays Google Drive authentication dialog with consent options
function show_oauth_dialog(abort_option) {
    const checkbox_html = abort_option ? render_html([{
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
                "content": tl("stopgauth")
            }
        }]) : "",
        dialog_elements = [{
                "div": {
                    "class": "popform",
                    "content": [{
                            "div": {
                                "class": "inputwrap",
                                "content": "<p><strong>" + tl("gauthsafely") + "</strong><br/>" + tl("gauthsync") + "</p>"
                            },
                        },
                        {
                            "div": {
                                "class": "inputwrap",
                                "content": "<div id='oauth_onload'><span class='icon-google2'></span>" + tl("signin") + "</div>"
                            }
                        }
                    ]
                }
            },
            {
                "div": {
                    "id": "pk_confirm",
                    "class": "noselect",
                    "content": checkbox_html
                }
            },
            {
                "input": {
                    "class": "submit",
                    "attr": {
                        "type": "submit",
                        "value": tl("okbttn")
                    }
                }
            }
        ],
        dialog_content = template_dialog({
            "id": "gdbu_dialog",
            "icon": "icon-googledrive",
            "title": tl("backuptogd"),
            "elements": dialog_elements
        });
    popdialog(dialog_content, "triggersubmit");
}

// Schedules OAuth popup display with configurable delay and abort option
function schedule_oauth_popup(abort_option) {
    canceldialog();
    setTimeout(function() {
        show_oauth_dialog(abort_option);
    }, 1200);
}

// Binds click handler to Google Drive login button
function init_google_login() {
    $(document).on("click", "#oauth_onload", function() {
        start_google_auth();
    })
}

// Initiates OAuth flow for Google Drive authentication
function start_google_auth() {
    if (glob_const.hostlocation === "local") {
        notify(tl("ganot"));
        return;
    }
    const auth_state = get_auth_status();
    if (auth_state.pass) {
        handle_auth_success();
        return;
    }
    if (!auth_state.active && !auth_state.expired) {
        if (auth_state.token) {
            set_auth_active();
            handle_auth_success();
            return;
        }
    }
    const consent_param = auth_state.expired == "norefresh" ? "&prompt=consent" : "",
        oauth_state = sha_sub(String(now_utc()) + generate_random_number(0, 4294967295), 32), // CSRF token, verified on return
        auth_url = "https://accounts.google.com/o/oauth2/auth?client_id=" + to.ga_id + "&redirect_uri=" + glob_const.redirect_uri + "&response_type=code&scope=" + glob_const.scope + "&access_type=offline&state=" + oauth_state + consent_param;
    br_set_session("oauth_state", oauth_state);
    glob_const.w_loc.href = auth_url;
}

// Only accept an authorization code that answers a login we started in this session
function valid_oauth_state(state) {
    const expected = br_get_session("oauth_state");
    br_remove_session("oauth_state");
    return Boolean(expected) && state === expected;
}

// Updates UI and triggers data sync after successful Google Drive authentication
function handle_auth_success(close_dialog) {
    glob_const.html.addClass("gdauth");
    notify(tl("gdsignedin"));
    reset_changes();
    update_switch_panel();
    if (close_dialog) {
        canceldialog();
    }
}

// Initiates Google Drive logout process with user confirmation
function start_google_logout() {
    const user_confirmed = confirm(tl("stopgdalert"));
    if (user_confirmed) {
        set_auth_inactive();
        handle_logout_success();
    }
}

// Updates UI and cleans up state after Google Drive logout
function handle_logout_success() {
    glob_const.html.removeClass("gdauth");
    notify(tl("gdsignedout"));
    const sp = $("#popup.showpu .switchpanel");
    if (sp.length) {
        sp.removeClass("true").addClass("false");
        $("#changelog").slideDown(300);
        return;
    }
    reset_changes();
    canceldialog();
}

// Updates switch panel state after successful Google Drive authentication
function update_switch_panel() {
    const sp = $("#popup.showpu .switchpanel");
    if (sp.length) {
        sp.addClass("true").removeClass("false");
        const app_data_list = $("#listappdata");
        if (app_data_list.length) {
            fetch_drive_files();
            return;
        }
        $("#changelog").slideUp(300);
        return;
    }
}

// ** Backup & File Management: **

// Handles Google Drive backup dialog form submission and logout confirmation
function handle_backup_dialog() {
    $(document).on("click", "#gdbu_dialog input.submit", function(event) {
        event.preventDefault();
        const dialog = $("#gdbu_dialog"),
            checkbox = dialog.find("#pk_confirmwrap"),
            is_checked = checkbox.data("checked");
        if (is_checked == true) {
            start_google_logout();
            return;
        }
        start_google_auth();
    })
}

// Binds click handler to Drive Backup toggle switch
function init_backup_toggle() {
    $(document).on("click", "#gdtrigger .switchpanel", function() {
        const auth_state = get_auth_status();
        if (auth_state.pass) {
            start_google_logout();
            return;
        }
        start_auth_flow(auth_state);
    })
}

// Updates Google Drive app data with rate limiting and error handling
function sync_drive_data(auth_state) {
    if (glob_let.pk_busy) {
        glob_let.pk_sync_queued = true;
        return;
    }
    const last_update = br_get_session("gd_timer"); // prevent Ddos
    if (last_update && (now_utc() - last_update) < 3000) {
        return;
    }
    const access_token = auth_state.token;
    if (!access_token) {
        return;
    }
    if (backup_locked()) { // sync once the seed is unlocked again
        glob_let.pk_sync_queued = true;
        return;
    }
    const backup_id = br_get_local("backupfile_id");
    if (backup_id) {
        const backup_blob = compile_backup_data("gd")?.blob;
        if (!backup_blob) {
            glob_let.pk_sync_queued = true;
            return;
        }
        br_set_session("gd_timer", now_utc());
        const request_data = {
            "api_url": glob_const.drivepath + "/upload/drive/v3/files/" + backup_id + "?uploadType=media&alt=json",
            "proxy": false,
            "params": {
                "method": "PATCH",
                "dataType": "json",
                "contentType": "application/json",
                "headers": {
                    "Authorization": "Bearer " + access_token
                },
                "data": backup_blob
            }
        };
        api_proxy(request_data).done(function(response) {
            // Success handling if needed  
        }).fail(function(xhr, status, error) {
            if (status === "error") {
                const error_response = xhr;
                if (error_response) {
                    const error_json = error_response.responseJSON;
                    if (error_json) {
                        const error_details = error_json.error;
                        if (error_details) {
                            if (error_details.code === 401) {
                                notify(tl("unauthorized"));
                                return;
                            }
                            if (error_details.code === 404) {
                                br_remove_local("backupfile_id"); // stale id, a locked seed retries after unlock
                                create_drive_file(access_token); // create file
                                return;
                            }
                        }
                    }
                }
                notify(tl("error"));
            }
        });
        return;
    }
    create_drive_file(access_token) // create file
}

// Creates new app data file in Google Drive with metadata
function create_drive_file(access_token) {
    const token_data = get_auth_status(),
        token_valid = token_data.pass,
        final_token = access_token || (token_valid ? token_data.token : false);
    if (final_token) {
        const backup_content = compile_backup_data("gd")?.blob;
        if (backup_content) {
            const file_blob = new Blob([backup_content], {
                    "type": "text/plain"
                }),
                file_meta = {
                    "modified": now_utc(),
                    "device": detect_device_type(),
                    "deviceid": glob_const.deviceid
                },
                file_config = {
                    "name": generate_backup_filename(),
                    "parents": ["appDataFolder"],
                    "mimeType": "text/plain",
                    "description": JSON.stringify(file_meta)
                },
                form_data = new FormData(),
                request = new XMLHttpRequest();
            form_data.append("metadata", new Blob([JSON.stringify(file_config)], {
                "type": "application/json"
            }));
            form_data.append("file", file_blob);
            request.open("post", "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id");
            request.setRequestHeader("Authorization", "Bearer " + final_token);
            request.responseType = "json";
            request.onload = function() {
                const file_id = request.response?.id;
                if (file_id) {
                    br_set_local("backupfile_id", file_id.toString());
                }
            };
            request.send(form_data);
        } else if (backup_locked()) {
            glob_let.pk_sync_queued = true;
        }
    }
}

// Binds click handler to app data listing trigger
function init_appdata_list() {
    $(document).on("click", "#listappdata .switchpanel", function() {
        fetch_drive_files();
    })
}

// Fetches and displays list of Google Drive app data files
function fetch_drive_files() {
    const auth_state = get_auth_status();
    if (!auth_state.pass) {
        start_auth_flow(auth_state);
        return;
    }
    const list_trigger = $("#listappdata .switchpanel"),
        backup_list = $("#gd_backuplist"),
        import_list = $("#importjson");
    if (backup_list.find("li").length) {
        if (list_trigger.hasClass("true")) {
            list_trigger.removeClass("true");
            backup_list.slideUp(300);
            import_list.slideDown(300);
            return;
        }
        list_trigger.addClass("true");
        backup_list.slideDown(300);
        import_list.slideUp(300);
        return;
    }
    api_proxy({
        "api_url": glob_const.drivepath + "/drive/v3/files?pageSize=10&spaces=appDataFolder&fields=*",
        "proxy": false,
        "params": {
            "method": "GET",
            "headers": {
                "Authorization": "Bearer " + auth_state.token
            }
        }
    }).done(function(response) {
        const files = response.files;
        if (files.length) {
            const sorted_files = files.sort(function(a, b) { // sort array by timestamp
                    const time_a = a.modifiedTime,
                        time_b = b.modifiedTime,
                        timestamp_a = time_a ? to_ts(time_a) : 2,
                        timestamp_b = time_b ? to_ts(time_b) : 1;
                    return timestamp_b - timestamp_a; // descending order
                }),
                backup_items = [];
            $.each(sorted_files, function(i, file) {
                const file_meta = JSON.parse(file.description),
                    device_type = file_meta.device,
                    device_id = file_meta.deviceid,
                    created_date = short_date(file_meta.modified),
                    modified_date = short_date(to_ts(file.modifiedTime)),
                    delete_btn = (device_id === glob_const.deviceid) ? "<div class='purge_bu icon-bin'></div>" : "",
                    backup_html = "<li data-gdbu_id='" + escape_attr(file.id) + "' data-device-id='" + escape_attr(device_id) + "' data-device='" + escape_attr(device_type) + "'><div class='restorefile icon-" + escape_attr(device_type) + "' title='" + escape_attr(device_type) + " (Created: " + created_date + ")'>" + modified_date + "<span class='lmodified'> (" + (file.size / 1000).toFixed(0) + " KB)</div>" + delete_btn + "</li>";
                backup_items.push(backup_html);
            });
            backup_list.prepend(backup_items.join("")).slideDown(300);
        } else {
            backup_list.prepend("<li>No files found</li>").slideDown(300);
        }
        import_list.slideUp(300);
        list_trigger.addClass("true");
    }).fail(function(xhr, status, error) {
        if (status === "error") {
            if (error === "Unauthorized") {
                list_trigger.removeClass("true");
                backup_list.slideUp(300);
                import_list.slideDown(300);
                notify(tl("unauthorized"));
                return;
            }
            if (error === "Not Found") {
                create_drive_file(); // create file
                return;
            }
            notify(tl("error"));
        }
    });
}

// Binds click handler to file deletion buttons
function init_file_delete() {
    $(document).on("click", ".purge_bu", function() {
        if (is_viewonly()) {
            show_view_only_error();
            return;
        }
        const auth_state = get_auth_status();
        if (!auth_state.pass) {
            start_auth_flow(auth_state);
            return;
        }
        const list_item = $(this).parent("li"),
            file_id = list_item.attr("data-gdbu_id"),
            user_confirmed = confirm(tl("deletefile", {
                "file": list_item.text()
            }));
        if (user_confirmed) {
            delete_drive_file(file_id, list_item, auth_state.token);
        }
    })
}

// Deletes specified file from Google Drive app data
function delete_drive_file(file_id, list_item, access_token, callback) {
    api_proxy({
        "api_url": glob_const.drivepath + "/drive/v3/files/" + file_id,
        "proxy": false,
        "params": {
            "method": "DELETE",
            "headers": {
                "Authorization": "Bearer " + access_token
            }
        }
    }).done(function(response) {
        if (list_item) {
            list_item.slideUp(300);
            notify(tl("filedeleted"));
        }
    }).fail(function(xhr, status, error) {
        if (status === "error") {
            if (error === "Not Found") {
                notify(tl("error") + ": " + tl("filenotfound"));
                return;
            }
            notify(tl("error"));
        }
    }).always(function(xhr, status, error) {
        if (callback === "restore") {
            reset_changes();
            glob_const.w_loc.href = glob_const.w_loc.pathname;
        }
    });
}