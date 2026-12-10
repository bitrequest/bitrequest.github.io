(function() {
    "use strict";
    if (window.top !== window) return;
    const pages = ["bip39_utils", "crypto_utils", "xmr_utils"],
        page = new URLSearchParams(location.search).get("t");
    if (!pages.includes(page)) {
        document.getElementById("index").hidden = false;
        return;
    }
    if (location.protocol === "file:") {
        location.replace(page + ".html");
        return;
    }
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox");
    frame.src = page + ".html";
    document.title = page + " - Bitrequest unit tests";
    document.body.appendChild(frame);
})();
