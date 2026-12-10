(function() {
    "use strict";
    if (self.origin !== "null") {
        document.documentElement.style.display = "none";
        const page = location.pathname.split("/").pop().replace(/\.html$/, "");
        location.replace("./?t=" + encodeURIComponent(page));
        return;
    }

    function run(name) {
        if (typeof window[name] === "function") window[name]();
    }

    document.addEventListener("click", function(e) {
        const el = e.target.closest("[data-run]");
        if (el) run(el.dataset.run);
    });
    document.addEventListener("change", function(e) {
        const el = e.target.closest("[data-change]");
        if (el) run(el.dataset.change);
    });
})();
