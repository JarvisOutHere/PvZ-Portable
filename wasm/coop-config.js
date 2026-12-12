// Connection settings for online co-op.
// PVZ_COOP_PEER_OPTS: PeerJS options (leave unset to use the free public PeerJS service).
// PVZ_COOP_ICE_URL: URL returning a WebRTC iceServers array (TURN relay credentials),
// used when players' networks block direct connections.
window.PVZ_COOP_ICE_URL = window.PVZ_COOP_ICE_URL || "";
// Metered relay: the front-end API key lives in relay-key.txt next to this file.
window.PVZ_COOP_METERED_APP = window.PVZ_COOP_METERED_APP || "plasmaretas";

window.pvzCoopPeerOptions = async function () {
    const opts = Object.assign({ debug: 1 }, window.PVZ_COOP_PEER_OPTS || {});
    const fallback = [{ urls: "stun:stun.l.google.com:19302" }];
    // Preferred: relay settings published with the site (relay-ice.json, added at build time).
    try {
        const res = await fetch("relay-ice.json", { cache: "no-store" });
        if (res.ok) {
            const ice = await res.json();
            if (Array.isArray(ice) && ice.length) { opts.config = { iceServers: fallback.concat(ice) }; return opts; }
        }
    } catch (e) {}
    let url = window.PVZ_COOP_ICE_URL;
    if (!url) {
        try {
            const key = (await (await fetch("relay-key.txt", { cache: "no-store" })).text()).trim();
            if (/^[A-Za-z0-9_-]{16,}$/.test(key))
                url = "https://" + window.PVZ_COOP_METERED_APP + ".metered.live/api/v1/turn/credentials?apiKey=" + key;
        } catch (e) {}
    }
    if (!url) return opts;
    try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 6000);
        const res = await fetch(url, { signal: ctl.signal });
        clearTimeout(timer);
        const ice = await res.json();
        if (Array.isArray(ice) && ice.length) opts.config = { iceServers: fallback.concat(ice) };
    } catch (e) {
        console.warn("[coop] could not load relay servers", e);
    }
    return opts;
};

// Chrome reads these from the other side's SDP: start the video near a sensible bitrate instead of
// ramping up from almost nothing (kbps).
window.pvzCoopStartBitrate = function (sdp) {
    return sdp.replace(/^(a=fmtp:(\d+) .*)$/gm, (line, all, pt) => {
        const isVideo = new RegExp("^a=rtpmap:" + pt + " (H264|VP8|VP9|AV1)/", "m").test(sdp);
        if (!isVideo || /x-google-start-bitrate/.test(line)) return line;
        return line + ";x-google-start-bitrate=1000;x-google-min-bitrate=300;x-google-max-bitrate=1500";
    });
};
