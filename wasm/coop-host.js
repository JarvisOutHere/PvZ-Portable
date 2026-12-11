// PvZ online co-op — host side.
// Streams the game canvas to one friend over WebRTC (via PeerJS) and feeds the
// friend's mouse into the game as player 2 (Module._pvzp_coop_*).
"use strict";
(function () {
    const STREAM_FPS = 30;
    const STREAM_W = 800;           // PvZ's native size: never send more pixels than this
    const MAX_BITRATE = 1500000;    // ~1.5 Mbps is plenty for 800x600 PvZ; WebRTC adapts down on slow links

    // Put H.264 first in the offer: Macs (and the friend's Safari/Chrome) encode/decode it in hardware.
    function preferH264(sdp) {
        const lines = sdp.split("\r\n");
        const m = lines.findIndex((l) => l.startsWith("m=video"));
        if (m < 0) return sdp;
        const h264 = lines.filter((l) => /^a=rtpmap:\d+ H264\//i.test(l)).map((l) => l.split(" ")[0].split(":")[1]);
        if (!h264.length) return sdp;
        const parts = lines[m].split(" ");
        const pts = parts.slice(3);
        lines[m] = parts.slice(0, 3).concat(h264.filter((p) => pts.includes(p)), pts.filter((p) => !h264.includes(p))).join(" ");
        return window.pvzCoopStartBitrate(lines.join("\r\n"));
    }

    let peer = null, friendConn = null, friendCall = null, inviteUrl = "";

    // Mirror the game's sound into a stream for the friend. Anything the game
    // connects to its speakers (AudioContext.destination) is also sent here.
    const audioTaps = new Map(); // AudioContext -> MediaStreamAudioDestinationNode
    function tapFor(ctx) {
        let tap = audioTaps.get(ctx);
        if (!tap) { tap = ctx.createMediaStreamDestination(); audioTaps.set(ctx, tap); }
        return tap;
    }
    const origConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target) {
        const r = origConnect.apply(this, arguments);
        try {
            if (target instanceof AudioDestinationNode) origConnect.call(this, tapFor(target.context));
        } catch (e) {}
        return r;
    };
    const ui = {};

    function el(tag, attrs, text) {
        const e = document.createElement(tag);
        Object.assign(e, attrs || {});
        if (text) e.textContent = text;
        return e;
    }

    function buildUi() {
        const bar = document.getElementById("save-toolbar");
        ui.btn = el("button", { id: "coop-invite-btn", title: "Invite a friend to play with you" }, "🌻 Invite friend");
        bar.insertBefore(ui.btn, bar.firstChild);

        ui.panel = el("div", { id: "coop-panel" });
        ui.panel.innerHTML =
            '<div id="coop-title">Play together</div>' +
            '<div id="coop-status">Setting up…</div>' +
            '<input id="coop-link" readonly>' +
            '<div id="coop-actions"><button id="coop-copy">Copy link</button>' +
            '<button id="coop-close">Hide</button><button id="coop-stop">Stop sharing</button></div>' +
            '<div id="coop-hint">Send this link to your friend (e.g. on WhatsApp). They open it in Chrome or Safari and get their own pink cursor.</div>';
        document.getElementById("canvas-container").appendChild(ui.panel);
        ui.status = ui.panel.querySelector("#coop-status");
        ui.link = ui.panel.querySelector("#coop-link");
        ui.panel.querySelector("#coop-copy").onclick = copyLink;
        ui.panel.querySelector("#coop-close").onclick = () => (ui.panel.style.display = "none");
        ui.panel.querySelector("#coop-stop").onclick = stopSharing;
        ui.btn.onclick = () => {
            ui.panel.style.display = "block";
            if (!peer) startSharing();
        };

        const css = el("style");
        css.textContent =
            "#coop-panel{display:none;position:absolute;top:44px;right:8px;width:320px;z-index:11;background:rgba(20,20,35,.94);" +
            "border:1px solid #ff50aa;border-radius:10px;padding:12px;color:#eee;font-size:14px;font-family:-apple-system,BlinkMacSystemFont,sans-serif}" +
            "#coop-title{font-weight:700;color:#ff50aa;margin-bottom:6px}#coop-status{margin-bottom:8px;color:#ccc}" +
            "#coop-link{width:100%;padding:6px;border-radius:6px;border:1px solid #555;background:#111;color:#eee;font-size:12px}" +
            "#coop-actions{display:flex;gap:6px;margin-top:8px}#coop-actions button{flex:1;background:#2b2b40;color:#ff50aa;border:1px solid #ff50aa;" +
            "border-radius:6px;padding:5px;cursor:pointer}#coop-hint{margin-top:8px;font-size:12px;color:#999;line-height:1.4}" +
            "#coop-invite-btn{color:#ff50aa!important;border-color:#ff50aa!important}";
        document.head.appendChild(css);
    }

    function setStatus(text) { ui.status.textContent = text; }

    function copyLink() {
        if (!inviteUrl) return;
        ui.link.select();
        (navigator.clipboard ? navigator.clipboard.writeText(inviteUrl) : Promise.reject())
            .catch(() => document.execCommand("copy"))
            .finally(() => setStatus("Link copied — send it to your friend."));
    }

    function randomId() {
        const a = new Uint8Array(6);
        crypto.getRandomValues(a);
        return "pvzcoop-" + Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
    }

    async function startSharing() {
        setStatus("Setting up…");
        peer = { destroyed: false, destroy() { this.destroyed = true; } }; // placeholder while loading
        const opts = await window.pvzCoopPeerOptions();
        if (peer.destroyed) { peer = null; return; }
        peer = new Peer(randomId(), opts);
        peer.on("open", (id) => {
            inviteUrl = new URL("join.html", location.href).href + "#" + id;
            ui.link.value = inviteUrl;
            setStatus("Ready. Waiting for your friend to open the link…");
            ui.btn.textContent = "🌻 Waiting for friend";
        });
        peer.on("connection", onFriendConnection);
        peer.on("disconnected", () => { if (peer && !peer.destroyed) peer.reconnect(); });
        peer.on("error", (err) => {
            console.warn("[coop] peer error", err);
            if (err.type === "peer-unavailable") return;
            setStatus("Connection problem (" + err.type + "). Try Stop sharing, then Invite again.");
        });
    }

    function onFriendConnection(conn) {
        if (friendConn && friendConn.open) {
            conn.on("open", () => { conn.send({ t: "busy" }); setTimeout(() => conn.close(), 500); });
            return;
        }
        friendConn = conn;
        conn.on("open", () => {
            Module._pvzp_coop_set_connected(1);
            setStatus("Your friend joined! 🎉");
            ui.btn.textContent = "🌻 Friend connected";
            setTimeout(() => (ui.panel.style.display = "none"), 2500);
            const stream = Module.canvas.captureStream(STREAM_FPS);
            stream.getVideoTracks().forEach((t) => { try { t.contentHint = "motion"; } catch (e) {} });
            audioTaps.forEach((tap) => tap.stream.getAudioTracks().forEach((t) => stream.addTrack(t)));
            friendCall = peer.call(conn.peer, stream, { sdpTransform: preferH264 });
            tuneSender(friendCall);
        });
        conn.on("data", (d) => {
            if (d && typeof d.t === "number") Module._pvzp_coop_mouse(d.t | 0, d.x | 0, d.y | 0);
        });
        const lost = () => {
            if (friendConn !== conn) return;
            Module._pvzp_coop_set_connected(0);
            if (friendCall) { try { friendCall.close(); } catch (e) {} }
            friendConn = friendCall = null;
            if (peer && !peer.destroyed) {
                ui.btn.textContent = "🌻 Waiting for friend";
                setStatus("Your friend left. The same link still works if they want to rejoin.");
            }
        };
        conn.on("close", lost);
        conn.on("error", lost);
    }

    // Keep the stream light: native 800x600, smooth frame rate over sharpness, capped bitrate.
    // Re-applied every few seconds because the canvas resizes with the window (and Retina).
    function tuneSender(call) {
        const apply = () => {
            if (friendCall !== call) return clearInterval(timer);
            const pc = call.peerConnection;
            if (!pc || pc.connectionState !== "connected") return;
            const scale = Math.max(1, (Module.canvas.width || STREAM_W) / STREAM_W);
            pc.getSenders().forEach((s) => {
                if (!s.track || s.track.kind !== "video") return;
                const p = s.getParameters();
                if (!p.encodings || !p.encodings.length) return;
                const e = p.encodings[0];
                if (Math.abs((e.scaleResolutionDownBy || 1) - scale) < 0.01 && e.maxBitrate === MAX_BITRATE &&
                    p.degradationPreference === "balanced") return;
                e.scaleResolutionDownBy = scale;
                e.maxBitrate = MAX_BITRATE;
                e.maxFramerate = STREAM_FPS;
                p.degradationPreference = "balanced";
                s.setParameters(p).catch((err) => console.warn("[coop] setParameters", err));
            });
        };
        const timer = setInterval(apply, 2000);
        setTimeout(apply, 500);
    }

    function stopSharing() {
        Module._pvzp_coop_set_connected(0);
        if (friendConn) { try { friendConn.send({ t: "bye" }); } catch (e) {} }
        if (peer) peer.destroy();
        peer = friendConn = friendCall = null;
        inviteUrl = "";
        ui.link.value = "";
        ui.btn.textContent = "🌻 Invite friend";
        setStatus("Sharing stopped.");
        ui.panel.style.display = "none";
    }

    window.addEventListener("beforeunload", () => { if (peer) peer.destroy(); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", buildUi);
    else buildUi();
})();
