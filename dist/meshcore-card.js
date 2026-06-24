(function () {
    'use strict';

    // Escape any string that originates from outside the card (HA entity state,
    // HA attributes, mesh radio adv_name, raw event payloads, etc.) before it is
    // interpolated into an innerHTML template literal. Without this, a hostile
    // node operator can inject arbitrary HTML/JS via fields like adv_name —
    // the meshcore firmware does not validate or sanitize these strings, and
    // neither the meshcore_py SDK nor the HA integration escape them.
    function escapeHtml(v) {
        if (v === null || v === undefined)
            return "";
        return String(v)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }
    function longestCommonPrefix(strs) {
        if (!strs.length)
            return "";
        let i = 0;
        while (i < strs[0].length && strs.every((s) => s[i] === strs[0][i]))
            i++;
        return strs[0].slice(0, i);
    }
    function longestCommonSuffix(strs) {
        const rev = strs.map((s) => [...s].reverse().join(""));
        return [...longestCommonPrefix(rev)].reverse().join("");
    }
    function isOnlineState(v) {
        // "on" covers binary_sensor connectivity entities (e.g. *_online_*),
        // which the meshcore-ha integration uses for repeater status.
        return ["online", "connected", "on", "1", "true"].includes(String(v).toLowerCase());
    }
    function formatLastSeen(ts, t) {
        if (!ts || ts === "unknown" || ts === "unavailable")
            return null;
        const diff = Math.floor(Date.now() / 1000 - Number(ts));
        if (isNaN(diff) || diff < 0)
            return null;
        if (diff < 60)
            return t("time.s_ago", { n: diff });
        if (diff < 3600)
            return t("time.m_ago", { n: Math.floor(diff / 60) });
        if (diff < 86400)
            return t("time.h_ago", { n: Math.floor(diff / 3600) });
        return t("time.d_ago", { n: Math.floor(diff / 86400) });
    }
    function batteryColor(pct) {
        const v = Number(pct);
        if (isNaN(v))
            return "var(--secondary-text-color)";
        if (v >= 50)
            return "var(--success-color, #4caf50)";
        if (v >= 20)
            return "var(--warning-color, #ff9800)";
        return "var(--error-color, #f44336)";
    }
    function formatUptime(days) {
        const v = parseFloat(String(days));
        if (isNaN(v) || v < 0)
            return null;
        const d = Math.floor(v);
        const h = Math.floor((v - d) * 24);
        if (d > 0)
            return `${d}d ${h}h`;
        return `${h}h`;
    }

    const STYLES = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  /* ============================================ */
  /* GLOBALNE ZMIENNE I KOLORY */
  /* ============================================ */
  :host {
    --mesh-green: #4ade80;
    --mesh-blue: #60a5fa;
    --mesh-orange: #fb923c;
    --mesh-red: #f87171;
    --mesh-purple: #a78bfa;
    --glass-border: rgba(128, 128, 128, 0.15);
    --glass-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
    --glass-shadow-hover: 0 6px 16px rgba(0, 0, 0, 0.1);
  }

  ha-card {
    padding: 20px;
    font-family: var(--paper-font-body1_-_font-family, var(--primary-font-family, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, sans-serif));
    font-size: var(--paper-font-body1_-_font-size, 14px);
    color: var(--primary-text-color);
    background: transparent;
    box-shadow: none;
  }

  /* Hub / Node shared */
  .hw-info { 
    font-size: var(--paper-font-caption_-_font-size, 12px); 
    opacity: 0.65;
    margin: 4px 0 6px; 
    letter-spacing: -0.01em;
  }
  .hub-name {
    font-weight: 600;
    font-size: 0.95rem;
    letter-spacing: -0.01em;
  }
  
  .count-badge {
    font-size: 10px;
    font-weight: 600;
    background: transparent;
    padding: 2px 10px;
    border-radius: 20px;
    border: 1px solid var(--glass-border);
    color: var(--secondary-text-color);
    letter-spacing: -0.01em;
    transition: all 0.2s ease;
  }
  .count-badge:hover {
    transform: scale(1.02);
  }
  
  .node-key { 
    font-family: var(--paper-font-code1_-_font-family, 'SF Mono', 'JetBrains Mono', monospace); 
    font-size: var(--paper-font-caption_-_font-size, 11px); 
    opacity: 0.6;
  }

  /* Status dots */
  .status-dot { 
    width: 10px; 
    height: 10px; 
    border-radius: 50%; 
    flex-shrink: 0; 
    display: inline-block;
    transition: box-shadow 0.3s ease;
  }
  .dot-online  { 
    background: var(--mesh-green); 
    box-shadow: 0 0 8px rgba(74, 222, 128, 0.6);
    animation: pulse-glow 2s ease-in-out infinite;
  }
  .dot-offline { 
    background: var(--secondary-text-color); 
    opacity: 0.4;
  }

  @keyframes pulse-glow {
    0%, 100% { box-shadow: 0 0 4px rgba(74, 222, 128, 0.4); }
    50% { box-shadow: 0 0 12px rgba(74, 222, 128, 0.8); }
  }

  /* Status text */
  .status-text {
    font-size: var(--paper-font-body1_-_font-size, 14px);
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .status-text.online { color: var(--mesh-green); }
  .status-text.offline { color: var(--secondary-text-color); opacity: 0.6; }

  /* Progress bars */
  .bar-row { 
    display: flex; 
    align-items: center; 
    justify-content: space-between; 
    margin: 12px 0 4px; 
    font-size: var(--paper-font-caption_-_font-size, 12px); 
  }
  .bar-label { 
    display: flex; 
    align-items: center; 
    gap: 5px; 
    color: var(--secondary-text-color);
    opacity: 0.7;
  }
  .bar-label-right { 
    display: flex; 
    align-items: center; 
    gap: 8px; 
  }
  .bar-val { 
    font-weight: 700; 
    color: var(--primary-text-color);
  }
  .bar-track { 
    height: 8px; 
    border-radius: 999px; 
    background: var(--glass-border);
    overflow: hidden; 
    margin-bottom: 8px; 
  }
  .bar-fill { 
    height: 100%; 
    border-radius: 999px; 
    transition: width 0.6s cubic-bezier(0.2, 0.9, 0.4, 1.1);
    box-shadow: 0 0 6px rgba(74, 222, 128, 0.3);
  }

  /* Chips */
  .chip-row, .node-chip-row { 
    display: flex; 
    flex-wrap: wrap; 
    gap: 8px; 
    margin: 6px 0; 
  }
  .chip {
    display: inline-flex; 
    align-items: center; 
    gap: 4px;
    font-size: var(--paper-font-caption_-_font-size, 12px); 
    font-weight: 500;
    background: transparent;
    padding: 6px 14px; 
    border-radius: 20px;
    color: var(--primary-text-color);
    border: 1px solid var(--glass-border);
    transition: transform 0.2s ease, box-shadow 0.2s ease;
  }
  .chip:hover {
    transform: translateY(-1px);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  }
  .chip-label { 
    color: var(--secondary-text-color); 
    font-weight: 400; 
    opacity: 0.7;
  }

  /* RF chips */
  .rf-row { 
    display: flex; 
    justify-content: center;
    flex-wrap: nowrap;
    gap: 12px; 
    margin: 6px 0 8px;
    overflow-x: auto;
    padding: 2px 0 6px 0;
  }
  .rf-chip { 
    font-size: var(--paper-font-caption_-_font-size, 11px); 
    padding: 4px 8px; 
    border-radius: 16px; 
    background: transparent;
    color: var(--secondary-text-color);
    font-weight: 500;
    white-space: nowrap;
    transition: all 0.2s ease;
    border: 1px solid var(--glass-border);
  }
  .rf-chip:hover {
    transform: translateY(-1px);
  }

  /* MQTT pills */
  .mqtt-row { 
    display: flex; 
    flex-wrap: wrap; 
    align-items: center; 
    justify-content: center;
    gap: 6px; 
    margin: 6px 0; 
  }
  .mqtt-label { 
    font-size: 10px; 
    color: var(--secondary-text-color); 
    font-weight: 600; 
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .mqtt-pill { 
    font-size: 10px;
    padding: 3px 10px;
    border-radius: 16px;
    font-weight: 500; 
    text-transform: capitalize;
    transition: transform 0.2s ease, box-shadow 0.2s ease;
    border: 1px solid var(--glass-border);
    white-space: nowrap;
    background: transparent;
  }
  .mqtt-pill:hover {
    transform: translateY(-1px);
  }
  .mqtt-pill.ok  { 
    color: var(--mesh-green); 
    border-color: rgba(74, 222, 128, 0.4);
  }
  .mqtt-pill.err { 
    color: var(--mesh-red); 
    border-color: rgba(248, 113, 113, 0.4);
  }

  /* Color helpers */
  .green  { color: var(--mesh-green); }
  .yellow { color: var(--mesh-orange); }
  .red    { color: var(--mesh-red); }
  .blue   { color: var(--mesh-blue); }
  .orange { color: var(--mesh-orange); }
  .dim    { color: var(--secondary-text-color); opacity: 0.5; }

  /* Clickable */
  .clickable { cursor: pointer; transition: opacity 0.2s ease; }
  .clickable:hover { opacity: 0.7; }

  /* Sections */
  .section-header {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: var(--secondary-text-color);
    margin: 14px 0 8px 0;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--glass-border);
    opacity: 0.7;
  }
  .section-header:first-of-type {
    margin-top: 0;
  }

  /* Nodes section */
  .nodes-section { margin-top: 8px; }
  .section-label {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: var(--secondary-text-color);
    padding: 8px 2px 6px;
    text-transform: uppercase;
    opacity: 0.7;
  }

  /* Node block - systemowe tło */
  .node-block { 
    padding: 16px 18px 14px; 
    border-radius: 24px; 
    margin-bottom: 12px; 
    background: transparent;
    border: 1px solid var(--glass-border);
    box-shadow: var(--glass-shadow);
    transition: transform 0.2s ease, box-shadow 0.2s ease;
  }
  .node-block:hover {
    transform: translateY(-2px);
    box-shadow: var(--glass-shadow-hover);
  }
  
  .node-offline { 
    opacity: 0.5;
    filter: grayscale(0.2);
  }

  .node-header { 
    display: flex; 
    align-items: center; 
    justify-content: space-between; 
    flex-wrap: wrap; 
    gap: 10px; 
  }
  .node-left { 
    display: flex; 
    align-items: center; 
    gap: 10px; 
    flex-wrap: wrap; 
    flex: 1; 
    min-width: 0; 
  }
  .node-right { 
    display: flex; 
    align-items: center; 
    gap: 8px; 
    flex-wrap: wrap; 
  }
  .node-name {
    font-size: 1.15rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    text-transform: capitalize;
    word-break: break-word;
    flex: 1;
    min-width: 0;
  }
  .type-badge {
    font-size: var(--paper-font-caption_-_font-size, 11px);
    color: var(--mesh-orange);
    background: transparent;
    padding: 4px 12px;
    border-radius: 20px;
    font-weight: 700;
    border: 1px solid rgba(251, 146, 60, 0.3);
    transition: all 0.2s ease;
  }
  .type-badge:hover {
    transform: translateY(-1px);
  }
  .node-header-badge {
    font-size: 10px;
    padding: 4px 10px;
    border-radius: 20px;
    background: transparent;
    white-space: nowrap;
    font-weight: 500;
    letter-spacing: -0.01em;
    border: 1px solid var(--glass-border);
  }

  .badge { 
    font-size: var(--paper-font-caption_-_font-size, 11px); 
    padding: 3px 10px; 
    border-radius: 20px; 
    background: transparent;
    color: var(--secondary-text-color); 
    font-weight: 500; 
    border: 1px solid var(--glass-border);
  }
  .badge.green  { color: var(--mesh-green); border-color: rgba(74, 222, 128, 0.3); }
  .badge.yellow { color: var(--mesh-orange); border-color: rgba(251, 146, 60, 0.3); }
  .badge.red    { color: var(--mesh-red); border-color: rgba(248, 113, 113, 0.3); }

  .node-route { 
    font-size: var(--paper-font-caption_-_font-size, 11px); 
    color: var(--secondary-text-color); 
    padding-left: 14px; 
    font-family: var(--paper-font-code1_-_font-family, monospace); 
    margin: 4px 0 8px; 
    overflow: hidden; 
    text-overflow: ellipsis; 
    white-space: nowrap;
    opacity: 0.6;
  }

  /* Signal row */
  .signal-row {
    display: flex;
    gap: 20px;
    margin: 12px 0 8px;
  }
  .signal-item {
    display: flex;
    align-items: baseline;
    gap: 6px;
    font-size: 13px;
  }
  .signal-label {
    font-weight: 500;
    color: var(--secondary-text-color);
    opacity: 0.7;
  }
  .signal-value {
    font-weight: 700;
    font-family: monospace;
    font-size: 14px;
  }

  /* Traffic grid */
  .traffic-grid {
    display: flex;
    justify-content: center;
    gap: 14px;
    flex-wrap: wrap;
    margin: 8px 0;
  }
  .traffic-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    background: transparent;
    padding: 8px 18px;
    border-radius: 20px;
    border: 1px solid var(--glass-border);
    min-width: 120px;
    transition: transform 0.2s ease, box-shadow 0.2s ease;
  }
  .traffic-item:hover {
    transform: translateY(-1px);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  }
  .traffic-label {
    font-size: 11px;
    color: var(--secondary-text-color);
    font-weight: 500;
    letter-spacing: -0.01em;
  }
  .traffic-value {
    font-weight: 800;
    font-size: 14px;
  }

  /* Advanced chips */
  .advanced-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 10px 0 6px;
    justify-content: center;
  }
  .advanced-chip {
    font-size: 10px;
    padding: 4px 12px;
    background: transparent;
    border-radius: 20px;
    color: var(--secondary-text-color);
    border: 1px solid var(--glass-border);
    transition: all 0.2s ease;
  }
  .advanced-chip:hover {
    transform: translateY(-1px);
    box-shadow: 0 1px 4px rgba(0,0,0,0.05);
  }

  /* Loc row */
  .loc-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin: 8px 0;
    flex-wrap: wrap;
  }
  .loc-coords {
    font-family: var(--paper-font-code1_-_font-family, monospace);
    font-size: 11px;
    background: transparent;
    padding: 4px 12px;
    border-radius: 20px;
    border: 1px solid var(--glass-border);
    color: var(--primary-text-color);
  }
  .map-link {
    font-size: 11px;
    font-weight: 500;
    color: var(--mesh-blue);
    text-decoration: none;
    padding: 4px 12px;
    border-radius: 20px;
    background: transparent;
    white-space: nowrap;
    border: 1px solid rgba(96, 165, 250, 0.3);
    transition: all 0.2s ease;
  }
  .map-link:hover {
    transform: translateY(-1px);
  }

  .empty { 
    text-align: center; 
    color: var(--secondary-text-color); 
    font-size: var(--paper-font-caption_-_font-size, 12px); 
    padding: 32px 20px; 
    line-height: 1.7;
    background: transparent;
    border-radius: 24px;
    border: 1px solid var(--glass-border);
  }

  /* Grid row constraint */
  ha-card.grid-rows { height: 100%; overflow: hidden; }

  /* Neighbors section */
  .neighbors-section {
    margin-top: 8px;
    padding-top: 4px;
  
  }

  .neighbors-header {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: var(--secondary-text-color);
    margin: 8px 0 6px 0;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--glass-border);
    opacity: 0.7;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .neighbors-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .neighbor-row {
    display: flex;
    flex-direction: column;
    padding: 10px 14px;
    background: transparent;
    border-radius: 18px;
    border: 1px solid var(--glass-border);
    transition: transform 0.2s ease, box-shadow 0.2s ease;
  }
  .neighbor-row:hover {
    transform: translateY(-1px);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  }

  .neighbor-main {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    width: 100%;
  }
  .neighbor-name {
    font-family: var(--paper-font-code1_-_font-family, monospace);
    font-size: 12px;
    font-weight: 700;
    color: var(--primary-text-color);
    max-width: 160px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .neighbor-snr {
    font-weight: 800;
    font-size: 12px;
    padding: 4px 10px;
    border-radius: 20px;
    background: transparent;
    border: 1px solid var(--glass-border);
  }
  .neighbor-snr.green { 
    color: var(--mesh-green); 
    border-color: rgba(74, 222, 128, 0.3);
  }
  .neighbor-snr.yellow { 
    color: var(--mesh-orange); 
    border-color: rgba(251, 146, 60, 0.3);
  }
  .neighbor-snr.orange { 
    color: var(--mesh-orange); 
    border-color: rgba(251, 146, 60, 0.3);
  }
  .neighbor-snr.red { 
    color: var(--mesh-red); 
    border-color: rgba(248, 113, 113, 0.3);
  }
  .neighbor-snr.dim { 
    color: var(--secondary-text-color); 
    opacity: 0.5; 
    font-weight: normal; 
  }

  .neighbor-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    align-items: center;
    margin-top: 6px;
    justify-content: center;
  }
  .neighbor-stat {
    font-size: 10px;
    color: var(--secondary-text-color);
    display: flex;
    align-items: center;
    gap: 4px;
    opacity: 0.6;
  }

  .neighbor-name.clickable, .neighbor-snr.clickable {
    cursor: pointer;
  }
  .neighbor-name.clickable:hover {
    color: var(--mesh-blue);
    text-decoration: underline;
  }
  .neighbor-snr.clickable:hover {
    opacity: 0.7;
  }

  /* Node title row */
  .node-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 6px;
    margin-bottom: 6px;
    justify-content: flex-start;
    text-align: left;
  }

  .node-title-row .hub-name,
  .node-title-row .node-name {
    font-size: 0.95rem;
    font-weight: 600;
  }
  /* Szare, neutralne tło – bez niebieskiego odcienia */
  .node-block {
    background: rgba(128, 128, 128, 0.05);
    backdrop-filter: blur(8px);
    border: 1px solid rgba(128, 128, 128, 0.12);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.08);
  }

  .node-block:hover {
    background: rgba(128, 128, 128, 0.08);
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.12);
  }

  .chip,
  .mqtt-pill,
  .neighbor-row,
  .traffic-item,
  .advanced-chip,
  .node-header-badge,
  .badge {
    background: rgba(128, 128, 128, 0.04);
    backdrop-filter: blur(4px);
    border: 1px solid rgba(128, 128, 128, 0.1);
  }

  .chip:hover,
  .mqtt-pill:hover,
  .neighbor-row:hover,
  .traffic-item:hover,
  .advanced-chip:hover {
    background: rgba(128, 128, 128, 0.07);
  }

  /* Dla paska baterii – delikatnie szary */
  .bar-track {
    background: rgba(128, 128, 128, 0.15);
  }

  /* Dla sekcji nagłówków – bez zmian */
  .section-header,
  .neighbors-header {
    border-bottom-color: rgba(128, 128, 128, 0.2);
  }

  /* Dark theme - tylko delikatne dostosowanie kolorów */
  @media (prefers-color-scheme: dark) {
    :host {
      --glass-border: rgba(255, 255, 255, 0.1);
    }
  }
`;

    // Longest suffix shared by at least half of the strings.
    //
    // Why: a node device's entities mostly end with `_<adv_name_slug>`
    // (e.g. `_yuba_crest_repeater`), but a few outliers — like
    // `_neighbor_<hex>` and `_neighbor_<hex>_seen` — don't, which makes the
    // strict longest-common-suffix collapse to "". A 50%-threshold suffix
    // stays robust against those outliers while still being conservative
    // enough to avoid false matches on small devices.
    function majoritySuffix(strs) {
        if (strs.length <= 1)
            return longestCommonSuffix(strs);
        const half = Math.ceil(strs.length / 2);
        let best = "";
        for (const candidate of strs) {
            // Walk down candidate's possible suffixes from longest. Only check
            // suffixes longer than `best` to avoid wasted work.
            for (let len = candidate.length; len > best.length; len--) {
                const suffix = candidate.slice(-len);
                let count = 0;
                for (const s of strs)
                    if (s.endsWith(suffix))
                        count++;
                if (count >= half) {
                    best = suffix;
                    break;
                }
            }
        }
        return best;
    }
    function discoverHubs(hass) {
        const hubs = {};
        const re = /^sensor\.meshcore_([a-f0-9]+)_node_count(?:_(.+))?$/;
        for (const id of Object.keys(hass.states)) {
            const m = id.match(re);
            if (m && !hubs[m[1]]) {
                hubs[m[1]] = { pubkey: m[1], name: m[2] || m[1], nodeCountEntity: id };
            }
        }
        return Object.values(hubs);
    }
    function discoverNodes(hass) {
        var _a, _b;
        if (!hass.entities || !hass.devices)
            return [];
        // Map hub device_id → hub pubkey
        const hubDeviceIds = new Set();
        const hubDeviceToPubkey = new Map();
        for (const [entityId, info] of Object.entries(hass.entities)) {
            const m = entityId.match(/^sensor\.meshcore_([a-f0-9]+)_node_count/);
            if (m && info.device_id) {
                hubDeviceIds.add(info.device_id);
                hubDeviceToPubkey.set(info.device_id, m[1]);
            }
        }
        // All meshcore devices that are not hub devices
        const meshcoreDeviceIds = new Set();
        for (const [, info] of Object.entries(hass.entities)) {
            if (info.platform === "meshcore" &&
                info.device_id &&
                !hubDeviceIds.has(info.device_id)) {
                meshcoreDeviceIds.add(info.device_id);
            }
        }
        const nodes = [];
        for (const deviceId of meshcoreDeviceIds) {
            const device = hass.devices[deviceId];
            if (!device)
                continue;
            // Resolve parent hub via via_device_id
            const hubPubkey = (_b = hubDeviceToPubkey.get((_a = device.via_device_id) !== null && _a !== void 0 ? _a : "")) !== null && _b !== void 0 ? _b : null;
            const deviceEntityIds = Object.entries(hass.entities)
                .filter(([, info]) => info.device_id === deviceId)
                .map(([id]) => id);
            // Neighbor entities (`..._neighbor_<hex>`, `..._neighbor_<hex>_seen`,
            // `..._neighbor_count`) are keyed by the *neighbor's* pubkey, not the
            // node-name slug every other entity shares. A repeater with many
            // neighbors makes these the majority, which defeats majoritySuffix and
            // collapses eSuffix — so entity lookups fail and the node renders
            // offline. Exclude them when deriving the prefix/suffix; fall back to the
            // full list if a device somehow exposes nothing else.
            const slugEntityIds = deviceEntityIds.filter((id) => !/_neighbor_(?:count$|[0-9a-f]+(?:_seen)?$)/.test(id));
            const suffixSource = slugEntityIds.length ? slugEntityIds : deviceEntityIds;
            const ePrefix = longestCommonPrefix(suffixSource);
            const eSuffix = majoritySuffix(suffixSource);
            nodes.push({
                name: device.name_by_user || device.name || deviceId,
                deviceId,
                hubPubkey,
                ePrefix,
                eSuffix,
            });
        }
        return nodes;
    }

    var card$4 = {
    	section_hubs: "HUBS",
    	section_nodes: "REMOTE NODES",
    	section_contacts: "CONTACTS",
    	hub_name: "Hub: {name}",
    	nodes_count: "◈ {n} Nodes",
    	empty_hubs: "No MeshCore hubs found.<br>Check the MeshCore integration is installed.",
    	empty_contacts: "No MeshCore contact nodes found.<br>Check the MeshCore integration is installed.",
    	map_link: "Map ↗",
    	unknown_location: "Unknown Location",
    	mqtt_label: "MQTT",
    	battery_label: "🔋 Battery",
    	tx_airtime_label: "📡 TX Airtime",
    	rx_airtime_label: "📡 RX Airtime",
    	type_repeater: "Repeater",
    	type_sensor: "Sensor",
    	rssi_badge: "RSSI {value} dBm",
    	snr_badge: "SNR {value} dB",
    	chip_ch1: "Ch1 ",
    	chip_rate: "Rate ",
    	chip_noise_floor: "Noise Floor ",
    	chip_uptime: "Up ",
    	chip_tx_rate: "TX/min ",
    	chip_rx_rate: "RX/min ",
    	chip_queue: "Queue ",
    	traffic_sent: "Sent",
    	traffic_received: "Received",
    	traffic_relayed: "Relayed",
    	traffic_canceled: "Canceled",
    	traffic_duplicate: "Duplicate",
    	telemetry_temp: "Temp",
    	telemetry_humidity: "Humidity",
    	telemetry_lux: "Lux",
    	telemetry_pressure: "Pressure",
    	section_channels: "CHANNELS",
    	empty_channels: "No MeshCore channels found.<br>Check the MeshCore integration is installed.",
    	neighbors_label: "NEIGHBORS",
    	no_neighbors_info: "No information about neighbors",
    	online: "Online",
    	offline: "Offline",
    	technical_section: "Technical",
    	location_section: "Location",
    	mqtt_section: "MQTT",
    	other_section: "Other",
    	traffic_section: "Network Traffic",
    	telemetry_section: "Telemetry",
    	rssi_label: "RSSI",
    	snr_label: "SNR",
    	snr_excellent: "excellent",
    	snr_good: "good",
    	snr_fair: "fair",
    	snr_poor: "poor",
    	neighbor_last_seen: "Last seen",
    	neighbor_contacts: "Connections (48h)"
    };
    var time$4 = {
    	s_ago: "{n}s ago",
    	m_ago: "{n}m ago",
    	h_ago: "{n}h ago",
    	d_ago: "{n}d ago"
    };
    var editor$4 = {
    	show_this_hub: "Show this hub",
    	show_this_node: "Show this node",
    	battery_entity: "Battery % entity (blank = auto-detect)",
    	voltage_entity: "Voltage entity (blank = auto-detect)",
    	location_entity: "Location entity with latitude/longitude attributes (optional)",
    	temperature_entity: "Temperature entity (optional)",
    	humidity_entity: "Humidity entity (optional)",
    	illuminance_entity: "Illuminance entity (optional)",
    	pressure_entity: "Pressure entity (optional)",
    	hub_section_title: "Hub: {name} ({key})",
    	max_contact_age: "Maximum contact age (days)",
    	no_hubs_detected: "No MeshCore hubs detected yet. Add the card, then edit to configure.",
    	node_order_label: "Node Display Order"
    };
    var en = {
    	card: card$4,
    	time: time$4,
    	editor: editor$4
    };

    var card$3 = {
    	section_hubs: "HUBS",
    	section_nodes: "NŒUDS DISTANTS",
    	section_contacts: "CONTACTS",
    	hub_name: "Hub : {name}",
    	nodes_count: "◈ {n} Nœuds",
    	empty_hubs: "Aucun hub MeshCore trouvé.<br>Vérifiez que l'intégration MeshCore est installée.",
    	empty_contacts: "Aucun nœud de contact MeshCore trouvé.<br>Vérifiez que l'intégration MeshCore est installée.",
    	map_link: "Carte ↗",
    	unknown_location: "Localisation inconnue",
    	mqtt_label: "MQTT",
    	battery_label: "🔋 Batterie",
    	tx_airtime_label: "📡 Temps d'antenne TX",
    	rx_airtime_label: "📡 Temps d'antenne RX",
    	type_repeater: "Répéteur",
    	type_sensor: "Capteur",
    	rssi_badge: "RSSI {value} dBm",
    	snr_badge: "SNR {value} dB",
    	chip_ch1: "Can1 ",
    	chip_rate: "Débit ",
    	chip_noise_floor: "Bruit de fond ",
    	chip_uptime: "Uptime ",
    	chip_tx_rate: "TX/min ",
    	chip_rx_rate: "RX/min ",
    	chip_queue: "File ",
    	traffic_sent: "Envoyé",
    	traffic_received: "Reçu",
    	traffic_relayed: "Relayé",
    	traffic_canceled: "Annulé",
    	traffic_duplicate: "Doublon",
    	telemetry_temp: "Temp",
    	telemetry_humidity: "Humidité",
    	telemetry_lux: "Lux",
    	telemetry_pressure: "Pression",
    	section_channels: "CANAUX",
    	empty_channels: "Aucun canal MeshCore trouvé.<br>Vérifiez que l'intégration MeshCore est installée.",
    	neighbors_label: "Voisins",
    	no_neighbors_info: "Aucune information sur les voisins",
    	online: "En ligne",
    	offline: "Hors ligne",
    	technical_section: "Technique",
    	location_section: "Localisation",
    	mqtt_section: "MQTT",
    	other_section: "Autre",
    	traffic_section: "Trafic réseau",
    	telemetry_section: "Télémétrie",
    	rssi_label: "RSSI",
    	snr_label: "SNR",
    	snr_excellent: "très bon",
    	snr_good: "bon",
    	snr_fair: "moyen",
    	snr_poor: "faible",
    	neighbor_last_seen: "Dernière vue",
    	neighbor_contacts: "Connexions (48h)"
    };
    var time$3 = {
    	s_ago: "il y a {n}s",
    	m_ago: "il y a {n}m",
    	h_ago: "il y a {n}h",
    	d_ago: "il y a {n}j"
    };
    var editor$3 = {
    	show_this_hub: "Afficher ce hub",
    	show_this_node: "Afficher ce nœud",
    	battery_entity: "Entité % batterie (vide = auto-détection)",
    	voltage_entity: "Entité de tension (vide = auto-détection)",
    	location_entity: "Entité de localisation avec attributs latitude/longitude (optionnel)",
    	temperature_entity: "Entité de température (optionnel)",
    	humidity_entity: "Entité d'humidité (optionnel)",
    	illuminance_entity: "Entité de luminosité (optionnel)",
    	pressure_entity: "Entité de pression (optionnel)",
    	hub_section_title: "Hub : {name} ({key})",
    	max_contact_age: "Âge maximum du contact (jours)",
    	no_hubs_detected: "Aucun hub MeshCore détecté pour l'instant. Ajoutez la carte, puis éditez-la pour la configurer.",
    	node_order_label: "Ordre d'affichage des nœuds"
    };
    var fr = {
    	card: card$3,
    	time: time$3,
    	editor: editor$3
    };

    var card$2 = {
    	section_hubs: "HUBS",
    	section_nodes: "AFSTANDS-NODES",
    	section_contacts: "CONTACTEN",
    	hub_name: "Hub: {name}",
    	nodes_count: "◈ {n} Nodes",
    	empty_hubs: "Geen MeshCore-hubs gevonden.<br>Controleer of de MeshCore-integratie is geïnstalleerd.",
    	empty_contacts: "Geen MeshCore-contactnodes gevonden.<br>Controleer of de MeshCore-integratie is geïnstalleerd.",
    	map_link: "Kaart ↗",
    	unknown_location: "Onbekende locatie",
    	mqtt_label: "MQTT",
    	battery_label: "🔋 Batterij",
    	tx_airtime_label: "📡 TX Airtime",
    	rx_airtime_label: "📡 RX Airtime",
    	type_repeater: "Repeater",
    	type_sensor: "Sensor",
    	rssi_badge: "RSSI {value} dBm",
    	snr_badge: "SNR {value} dB",
    	chip_ch1: "K1 ",
    	chip_rate: "Snelheid ",
    	chip_noise_floor: "Ruissvloer ",
    	chip_uptime: "Uptime ",
    	chip_tx_rate: "TX/min ",
    	chip_rx_rate: "RX/min ",
    	chip_queue: "Wachtrij ",
    	traffic_sent: "Verzonden",
    	traffic_received: "Ontvangen",
    	traffic_relayed: "Doorgestuurd",
    	traffic_canceled: "Geannuleerd",
    	traffic_duplicate: "Duplicaat",
    	telemetry_temp: "Temp",
    	telemetry_humidity: "Vochtigheid",
    	telemetry_lux: "Lux",
    	telemetry_pressure: "Druk",
    	section_channels: "KANALEN",
    	empty_channels: "Geen MeshCore-kanalen gevonden.<br>Controleer of de MeshCore-integratie is geïnstalleerd.",
    	neighbors_label: "BUREN",
    	no_neighbors_info: "Geen informatie over buren",
    	online: "Online",
    	offline: "Offline",
    	technical_section: "Technisch",
    	location_section: "Locatie",
    	mqtt_section: "MQTT",
    	other_section: "Overig",
    	traffic_section: "Netwerkverkeer",
    	telemetry_section: "Telemetrie",
    	rssi_label: "RSSI",
    	snr_label: "SNR",
    	snr_excellent: "uitstekend",
    	snr_good: "goed",
    	snr_fair: "matig",
    	snr_poor: "slecht",
    	neighbor_last_seen: "Laatst gezien",
    	neighbor_contacts: "Verbindingen (48u)"
    };
    var time$2 = {
    	s_ago: "{n}s geleden",
    	m_ago: "{n}m geleden",
    	h_ago: "{n}u geleden",
    	d_ago: "{n}d geleden"
    };
    var editor$2 = {
    	show_this_hub: "Toon deze hub",
    	show_this_node: "Toon deze node",
    	battery_entity: "Batterij % entiteit (leeg = auto-detectie)",
    	voltage_entity: "Spanningsentiteit (leeg = auto-detectie)",
    	location_entity: "Locatie-entiteit met breedtegraad/lengtegraad attributen (optioneel)",
    	temperature_entity: "Temperatuurentiteit (optioneel)",
    	humidity_entity: "Vochtigheidsentiteit (optioneel)",
    	illuminance_entity: "Lichtsterkte-entiteit (optioneel)",
    	pressure_entity: "Drukentiteit (optioneel)",
    	hub_section_title: "Hub: {name} ({key})",
    	max_contact_age: "Maximale contactleeftijd (dagen)",
    	no_hubs_detected: "Nog geen MeshCore-hubs gedetecteerd. Voeg de kaart toe en bewerk deze om te configureren.",
    	node_order_label: "Weergavevolgorde nodes"
    };
    var nl = {
    	card: card$2,
    	time: time$2,
    	editor: editor$2
    };

    var card$1 = {
    	section_hubs: "HUBS",
    	section_nodes: "ENTFERNTE KNOTEN",
    	section_contacts: "KONTAKTE",
    	hub_name: "Hub: {name}",
    	nodes_count: "◈ {n} Knoten",
    	empty_hubs: "Keine MeshCore-Hubs gefunden.<br>Prüfen Sie, ob die MeshCore-Integration installiert ist.",
    	empty_contacts: "Keine MeshCore-Kontaktknoten gefunden.<br>Prüfen Sie, ob die MeshCore-Integration installiert ist.",
    	map_link: "Karte ↗",
    	unknown_location: "Unbekannter Standort",
    	mqtt_label: "MQTT",
    	battery_label: "🔋 Batterie",
    	tx_airtime_label: "📡 TX Airtime",
    	rx_airtime_label: "📡 RX Airtime",
    	type_repeater: "Repeater",
    	type_sensor: "Sensor",
    	rssi_badge: "RSSI {value} dBm",
    	snr_badge: "SNR {value} dB",
    	chip_ch1: "Kanal 1 ",
    	chip_rate: "Rate ",
    	chip_noise_floor: "Rauschpegel ",
    	chip_uptime: "Laufzeit ",
    	chip_tx_rate: "TX/Min ",
    	chip_rx_rate: "RX/Min ",
    	chip_queue: "Warteschlange ",
    	traffic_sent: "Gesendet",
    	traffic_received: "Empfangen",
    	traffic_relayed: "Weitergeleitet",
    	traffic_canceled: "Abgebrochen",
    	traffic_duplicate: "Duplikat",
    	telemetry_temp: "Temp",
    	telemetry_humidity: "Feuchtigkeit",
    	telemetry_lux: "Lux",
    	telemetry_pressure: "Druck",
    	section_channels: "KANÄLE",
    	empty_channels: "Keine MeshCore-Kanäle gefunden.<br>Prüfen Sie, ob die MeshCore-Integration installiert ist.",
    	neighbors_label: "Nachbarn",
    	no_neighbors_info: "Keine Informationen über Nachbarn",
    	online: "Online",
    	offline: "Offline",
    	technical_section: "Technisch",
    	location_section: "Standort",
    	mqtt_section: "MQTT",
    	other_section: "Andere",
    	traffic_section: "Netzwerkverkehr",
    	telemetry_section: "Telemetrie",
    	rssi_label: "RSSI",
    	snr_label: "SNR",
    	snr_excellent: "sehr gut",
    	snr_good: "gut",
    	snr_fair: "mäßig",
    	snr_poor: "schlecht",
    	neighbor_last_seen: "Zuletzt gesehen",
    	neighbor_contacts: "Verbindungen (48h)"
    };
    var time$1 = {
    	s_ago: "vor {n}s",
    	m_ago: "vor {n}m",
    	h_ago: "vor {n}h",
    	d_ago: "vor {n}d"
    };
    var editor$1 = {
    	show_this_hub: "Diesen Hub anzeigen",
    	show_this_node: "Diesen Knoten anzeigen",
    	battery_entity: "Batterie % Entität (leer = Auto-Erkennung)",
    	voltage_entity: "Spannungs-Entität (leer = Auto-Erkennung)",
    	location_entity: "Standort-Entität mit Breitengrad/Längengrad-Attributen (optional)",
    	temperature_entity: "Temperatur-Entität (optional)",
    	humidity_entity: "Feuchtigkeits-Entität (optional)",
    	illuminance_entity: "Beleuchtungsstärke-Entität (optional)",
    	pressure_entity: "Druck-Entität (optional)",
    	hub_section_title: "Hub: {name} ({key})",
    	max_contact_age: "Maximales Kontakt-Alter (Tage)",
    	no_hubs_detected: "Noch keine MeshCore-Hubs erkannt. Fügen Sie die Karte hinzu und bearbeiten Sie sie anschließend zur Konfiguration.",
    	node_order_label: "Anzeigereihenfolge der Knoten"
    };
    var de = {
    	card: card$1,
    	time: time$1,
    	editor: editor$1
    };

    var card = {
    	section_hubs: "HUBY",
    	section_nodes: "WĘZŁY ZDALNE",
    	section_contacts: "KONTAKTY",
    	hub_name: "Hub: {name}",
    	nodes_count: "◈ {n} Węzłów",
    	empty_hubs: "Nie znaleziono hubów MeshCore.<br>Sprawdź, czy integracja MeshCore jest zainstalowana.",
    	empty_contacts: "Nie znaleziono węzłów kontaktowych MeshCore.<br>Sprawdź, czy integracja MeshCore jest zainstalowana.",
    	map_link: "Mapa ↗",
    	unknown_location: "Nieznana lokalizacja",
    	mqtt_label: "MQTT",
    	battery_label: "🔋 Bateria",
    	tx_airtime_label: "📡 Czas nadawania",
    	rx_airtime_label: "📡 Czas odbioru",
    	type_repeater: "Repeater",
    	type_sensor: "Czujnik",
    	rssi_badge: "RSSI {value} dBm",
    	snr_badge: "SNR {value} dB",
    	chip_ch1: "Kanał ",
    	chip_rate: "Prędkość ",
    	chip_noise_floor: "Poziom szumu ",
    	chip_uptime: "Czas pracy ",
    	chip_tx_rate: "TX/min ",
    	chip_rx_rate: "RX/min ",
    	chip_queue: "Kolejka ",
    	traffic_sent: "Wysłane",
    	traffic_received: "Odebrane",
    	traffic_relayed: "Przekazane",
    	traffic_canceled: "Anulowane",
    	traffic_duplicate: "Duplikaty",
    	telemetry_temp: "Temperatura",
    	telemetry_humidity: "Wilgotność",
    	telemetry_lux: "Luks",
    	telemetry_pressure: "Ciśnienie",
    	section_channels: "KANAŁY",
    	empty_channels: "Nie znaleziono kanałów MeshCore.<br>Sprawdź, czy integracja MeshCore jest zainstalowana.",
    	neighbors_label: "SĄSIEDZI",
    	no_neighbors_info: "Brak informacji o sąsiadach",
    	online: "Online",
    	offline: "Offline",
    	technical_section: "Techniczne",
    	location_section: "Lokalizacja",
    	mqtt_section: "MQTT",
    	other_section: "Inne",
    	traffic_section: "Ruch sieciowy",
    	telemetry_section: "Telemetria",
    	rssi_label: "RSSI",
    	snr_label: "SNR",
    	snr_excellent: "bardzo dobry",
    	snr_good: "dobry",
    	snr_fair: "średni",
    	snr_poor: "słaby",
    	neighbor_last_seen: "Ostatnio widziany",
    	neighbor_contacts: "Połączenia (48h)"
    };
    var time = {
    	s_ago: "{n} s temu",
    	m_ago: "{n} min temu",
    	h_ago: "{n} godz temu",
    	d_ago: "{n} dni temu"
    };
    var editor = {
    	show_this_hub: "Pokaż ten hub",
    	show_this_node: "Pokaż ten węzeł",
    	battery_entity: "Encja baterii % (puste = automatyczne wykrywanie)",
    	voltage_entity: "Encja napięcia (puste = automatyczne wykrywanie)",
    	location_entity: "Encja lokalizacji z atrybutami szerokości/długości geograficznej (opcjonalne)",
    	temperature_entity: "Encja temperatury (opcjonalne)",
    	humidity_entity: "Encja wilgotności (opcjonalne)",
    	illuminance_entity: "Encja natężenia oświetlenia (opcjonalne)",
    	pressure_entity: "Encja ciśnienia (opcjonalne)",
    	hub_section_title: "Hub: {name} ({key})",
    	max_contact_age: "Maksymalny wiek kontaktu (dni)",
    	no_hubs_detected: "Nie wykryto jeszcze żadnych hubów MeshCore. Dodaj kartę, a następnie edytuj, aby skonfigurować.",
    	node_order_label: "Kolejność wyświetlania węzłów"
    };
    var pl = {
    	card: card,
    	time: time,
    	editor: editor
    };

    const languages = { en, fr, nl, de, pl };
    function lookup(obj, parts) {
        let cur = obj;
        for (const p of parts) {
            if (cur !== null && typeof cur === "object")
                cur = cur[p];
            else
                return undefined;
        }
        return typeof cur === "string" ? cur : undefined;
    }
    function makeLocalize(lang) {
        return (key, vars) => {
            var _a, _b;
            const parts = key.split(".");
            const dict = (_a = languages[lang]) !== null && _a !== void 0 ? _a : languages["en"];
            let val = (_b = lookup(dict, parts)) !== null && _b !== void 0 ? _b : lookup(languages["en"], parts);
            if (val === undefined)
                return key;
            if (vars)
                val = val.replace(/\{(\w+)\}/g, (_, k) => { var _a; return String((_a = vars[k]) !== null && _a !== void 0 ? _a : `{${k}}`); });
            return val;
        };
    }

    class MeshcoreCard extends HTMLElement {
        constructor() {
            super();
            this._fp = null;
            this._lastRender = 0;
            this._renderTimer = null;
            this._trimTimer = null;
            this.attachShadow({ mode: "open" });
            this.shadowRoot.addEventListener("click", (e) => {
                const el = e.target.closest("[data-entity]");
                if (el === null || el === void 0 ? void 0 : el.dataset["entity"]) {
                    const event = new Event("hass-more-info", { bubbles: true, composed: true });
                    event.detail = {
                        entityId: el.dataset["entity"],
                    };
                    this.dispatchEvent(event);
                }
            });
        }
        setConfig(config) {
            this._config = config;
            this._fp = null; // force re-render on config change
            this._render();
        }
        set hass(hass) {
            this._hass = hass;
            const fp = Object.entries(hass.states)
                .filter(([id]) => id.includes("meshcore"))
                .map(([id, s]) => `${id}=${s.state}@${s.last_changed}`)
                .join("|");
            if (fp === this._fp)
                return;
            this._fp = fp;
            const now = Date.now();
            if (now - this._lastRender >= 10000) {
                this._lastRender = now;
                this._render();
            }
            else if (!this._renderTimer) {
                const delay = 10000 - (now - this._lastRender);
                this._renderTimer = setTimeout(() => {
                    this._renderTimer = null;
                    this._lastRender = Date.now();
                    this._render();
                }, delay);
            }
        }
        // ── Entity accessors ───────────────────────────────────────────────────────
        _val(id) {
            var _a;
            if (!id)
                return null;
            const s = (_a = this._hass) === null || _a === void 0 ? void 0 : _a.states[id];
            return s ? s.state : null;
        }
        _attr(id, attr) {
            var _a, _b, _c;
            if (!id)
                return null;
            return (_c = (_b = (_a = this._hass) === null || _a === void 0 ? void 0 : _a.states[id]) === null || _b === void 0 ? void 0 : _b.attributes[attr]) !== null && _c !== void 0 ? _c : null;
        }
        _exists(id) {
            var _a;
            return !!id && !!((_a = this._hass) === null || _a === void 0 ? void 0 : _a.states[id]);
        }
        _find(prefix) {
            if (!this._hass)
                return null;
            if (this._hass.states[prefix])
                return prefix;
            for (const id of Object.keys(this._hass.states)) {
                if (id.startsWith(prefix + "_"))
                    return id;
            }
            return null;
        }
        _findEntityByDevice(deviceId, metric, ePrefix, eSuffix) {
            var _a;
            if (!deviceId || !((_a = this._hass) === null || _a === void 0 ? void 0 : _a.entities))
                return null;
            const pLen = (ePrefix || "").length;
            const sLen = (eSuffix || "").length;
            // First pass: strip the discovered prefix/suffix and match the metric
            // exactly (or as the last underscored segment of the core). This is
            // the precise path when discovery's eSuffix correctly identifies the
            // node-name slug.
            for (const [entityId, info] of Object.entries(this._hass.entities)) {
                if (info.device_id !== deviceId)
                    continue;
                const core = entityId.slice(pLen, sLen ? -sLen : undefined);
                if (core === metric || core.endsWith(`_${metric}`))
                    return entityId;
            }
            // Fallback for older entity-ID formats with no node-name suffix:
            // accept entities whose ID ends exactly in `_<metric>`. We don't
            // also `includes(_<metric>_)` because that over-matches — e.g.
            // `_battery_percentage_*` would falsely satisfy metric "battery".
            for (const [entityId, info] of Object.entries(this._hass.entities)) {
                if (info.device_id !== deviceId)
                    continue;
                if (entityId.endsWith(`_${metric}`))
                    return entityId;
            }
            return null;
        }
        // ── Discovery ─────────────────────────────────────────────────────────────
        _discoverHubs() {
            if (!this._hass)
                return [];
            return discoverHubs(this._hass);
        }
        _discoverNodes() {
            if (!this._hass)
                return [];
            return discoverNodes(this._hass);
        }
        _hubEntity(pubkey, hubName, metric) {
            if (!this._hass)
                return null;
            const exact = `sensor.meshcore_${pubkey}_${metric}_${hubName}`;
            if (this._hass.states[exact])
                return exact;
            return this._find(`sensor.meshcore_${pubkey}_${metric}`);
        }
        /** Find the contact binary_sensor for a node (matched by adv_name attribute). */
        _contactEntity(nodeName) {
            var _a;
            if (!this._hass)
                return null;
            for (const [id, state] of Object.entries(this._hass.states)) {
                if (!/^binary_sensor\.meshcore_.*_contact$/.test(id))
                    continue;
                if (String((_a = state.attributes["adv_name"]) !== null && _a !== void 0 ? _a : "") === nodeName)
                    return id;
            }
            return null;
        }
        // ── Config helpers ─────────────────────────────────────────────────────────
        _hubCfg(pubkey) {
            var _a, _b;
            const v = ((_b = (_a = this._config) === null || _a === void 0 ? void 0 : _a.hubs) !== null && _b !== void 0 ? _b : {})[pubkey];
            if (v && typeof v === "object")
                return v;
            return { enabled: v !== false };
        }
        _nodeCfg(name) {
            var _a, _b;
            const v = ((_b = (_a = this._config) === null || _a === void 0 ? void 0 : _a.nodes) !== null && _b !== void 0 ? _b : {})[name];
            if (v && typeof v === "object")
                return v;
            return { enabled: v !== false };
        }
        // ── Rendering helpers ──────────────────────────────────────────────────────
        _progressBar(pct, color) {
            const w = Math.min(100, Math.max(0, Number(pct) || 0));
            return `<div class="bar-track"><div class="bar-fill" style="width:${w}%;background:${color}"></div></div>`;
        }
        _chip(id, label, value, cls = "") {
            if (!id || value === null)
                return "";
            const blank = value === "unknown" || value === "unavailable";
            return `<span class="chip ${cls} clickable" data-entity="${escapeHtml(id)}">${label ? `<span class="chip-label">${escapeHtml(label)}</span>` : ""}${blank ? "—" : escapeHtml(value)}</span>`;
        }
        _locLink(lat, lon, entityId, t) {
            if (!entityId)
                return "";
            const latF = parseFloat(String(lat)).toFixed(5);
            const lonF = parseFloat(String(lon)).toFixed(5);
            const url = `https://analyzer.letsmesh.net/map?lat=${latF}&long=${lonF}&zoom=10`;
            return `<div class="loc-row">
      <span class="loc-coords clickable" data-entity="${escapeHtml(entityId)}">📍 ${latF}, ${lonF}</span>
      <a class="map-link" href="${url}" target="_blank" rel="noopener">${escapeHtml(t("card.map_link"))}</a>
    </div>`;
        }
        // ── Neighbors helpers ──────────────────────────────────────────────────────
        _getNeighbors(deviceId) {
            var _a, _b, _c, _d, _e, _f;
            if (!this._hass || !deviceId)
                return [];
            const neighbors = [];
            const neighborMap = new Map();
            // Find all neighbor entities for this device
            for (const [entityId, info] of Object.entries(this._hass.entities || {})) {
                if (info.device_id !== deviceId)
                    continue;
                // Match neighbor_XXXXXX_seen entities (raw ID value)
                const seenMatch = entityId.match(/_neighbor_([0-9a-f]+)_seen$/);
                if (seenMatch) {
                    const neighborId = seenMatch[1];
                    if (!neighborMap.has(neighborId)) {
                        neighborMap.set(neighborId, {});
                    }
                    const seenVal = this._val(entityId);
                    if (seenVal !== null && seenVal !== 'unknown' && seenVal !== 'unavailable') {
                        const existing = neighborMap.get(neighborId);
                        existing.rawSeen = seenVal;
                        existing.seenId = entityId;
                    }
                }
                // Match neighbor_XXXXXX entities (SNR value)
                const neighborMatch = entityId.match(/_neighbor_([0-9a-f]+)$/);
                if (neighborMatch && !entityId.endsWith('_seen')) {
                    const neighborId = neighborMatch[1];
                    if (!neighborMap.has(neighborId)) {
                        neighborMap.set(neighborId, {});
                    }
                    const val = this._val(entityId);
                    const state = (_a = this._hass) === null || _a === void 0 ? void 0 : _a.states[entityId];
                    // Get timestamp of LAST CHANGE - when SNR actually changed
                    let lastSeenTimestamp = null;
                    if (state && state.last_changed) {
                        lastSeenTimestamp = new Date(state.last_changed).getTime() / 1000;
                    }
                    else if (state && state.last_updated) {
                        lastSeenTimestamp = new Date(state.last_updated).getTime() / 1000;
                    }
                    // Only if we don't already have lastSeen from SEEN entity (or it's older)
                    const existing = neighborMap.get(neighborId);
                    const existingLastSeen = existing.lastSeen;
                    if (lastSeenTimestamp && (!existingLastSeen || lastSeenTimestamp < existingLastSeen)) {
                        existing.lastSeen = lastSeenTimestamp;
                    }
                    if (val !== null && val !== 'unknown' && val !== 'unavailable') {
                        const numVal = parseFloat(val);
                        if (!isNaN(numVal)) {
                            existing.snr = numVal;
                            existing.snrId = entityId;
                        }
                    }
                }
            }
            // Get neighbor names from contact entities
            for (const [neighborId, data] of neighborMap) {
                let neighborName = neighborId.substring(0, 8);
                let contactEntityId = null;
                for (const [entityId, state] of Object.entries(this._hass.states)) {
                    if (!/^binary_sensor\.meshcore_.*_contact$/.test(entityId))
                        continue;
                    const advId = state.attributes["adv_id"];
                    if (advId && String(advId) === neighborId) {
                        neighborName = state.attributes["adv_name"] || neighborName;
                        contactEntityId = entityId;
                        break;
                    }
                    if (entityId.includes(neighborId)) {
                        neighborName = state.attributes["adv_name"] || neighborName;
                        contactEntityId = entityId;
                        break;
                    }
                }
                neighbors.push({
                    id: neighborId,
                    name: neighborName,
                    contactEntityId: contactEntityId,
                    snr: (_b = data.snr) !== null && _b !== void 0 ? _b : null,
                    snrId: (_c = data.snrId) !== null && _c !== void 0 ? _c : null,
                    lastSeen: (_d = data.lastSeen) !== null && _d !== void 0 ? _d : null,
                    rawSeen: (_e = data.rawSeen) !== null && _e !== void 0 ? _e : null,
                    seenId: (_f = data.seenId) !== null && _f !== void 0 ? _f : null,
                });
            }
            // Sort by SNR (best first)
            neighbors.sort((a, b) => {
                const aSnr = a.snr !== null ? Number(a.snr) : -100;
                const bSnr = b.snr !== null ? Number(b.snr) : -100;
                return bSnr - aSnr;
            });
            return neighbors;
        }
        _getSnrClass(snr) {
            const v = Number(snr);
            if (isNaN(v))
                return 'dim';
            if (v >= 10)
                return 'green';
            if (v >= 6)
                return 'yellow';
            if (v >= 0)
                return 'orange';
            return 'red';
        }
        _snrDescription(snr, t) {
            if (snr === null || isNaN(snr))
                return "";
            if (snr >= 10)
                return t("card.snr_excellent");
            if (snr >= 6)
                return t("card.snr_good");
            if (snr >= 0)
                return t("card.snr_fair");
            return t("card.snr_poor");
        }
        _formatNeighborLastSeen(timestamp) {
            if (!timestamp)
                return '?';
            const now = Math.floor(Date.now() / 1000);
            const diff = now - timestamp;
            if (diff < 0)
                return '?';
            if (diff < 60) {
                const seconds = Math.floor(diff);
                return `${seconds}s`;
            }
            if (diff < 3600) {
                const minutes = Math.floor(diff / 60);
                return `${minutes}m`;
            }
            if (diff < 86400) {
                const hours = Math.ceil(diff / 3600);
                return `${hours}h`;
            }
            const days = Math.floor(diff / 86400);
            return `${days}d`;
        }
        // ── Hub rendering ──────────────────────────────────────────────────────────
        _renderHub(hub, t) {
            var _a, _b, _c, _d, _e, _f, _g;
            const { pubkey, name } = hub;
            const e = (m) => this._hubEntity(pubkey, name, m);
            const hubCfg = this._hubCfg(pubkey);
            const statusId = e("node_status");
            const countId = hub.nodeCountEntity;
            const battPctId = (_a = hubCfg.battery_entity) !== null && _a !== void 0 ? _a : e("battery_percentage");
            const battVId = (_b = hubCfg.voltage_entity) !== null && _b !== void 0 ? _b : e("battery_voltage");
            const freqId = e("frequency");
            const bwId = e("bandwidth");
            const sfId = e("spreading_factor");
            const txPowId = e("tx_power");
            const latId = e("latitude");
            const lonId = e("longitude");
            const rateLimId = e("request_rate_limiter");
            const ch1VId = e("ch1_voltage");
            const mqttIds = Object.keys((_d = (_c = this._hass) === null || _c === void 0 ? void 0 : _c.states) !== null && _d !== void 0 ? _d : {})
                .filter((id) => /meshcore_[a-f0-9]+_mqtt/.test(id) && id.includes(pubkey))
                .sort();
            const status = (_e = this._val(statusId)) !== null && _e !== void 0 ? _e : "unknown";
            const battPct = this._val(battPctId);
            const battV = this._val(battVId);
            const nodeCount = this._val(countId);
            const freq = this._val(freqId);
            const bw = this._val(bwId);
            const sf = this._val(sfId);
            const txPow = this._val(txPowId);
            const lat = this._val(latId);
            const lon = this._val(lonId);
            const hwModel = this._attr(statusId, "hw_model") || this._attr(countId, "hw_model");
            const firmware = this._attr(statusId, "firmware_version") || this._attr(countId, "firmware_version");
            const online = isOnlineState(status);
            const battCol = batteryColor(battPct);
            const showRf = freq || bw || sf || txPow;
            // Clean hub name (remove MeshCore if present)
            let displayName = name.replace(/_/g, " ");
            const meshcorePattern = /^MeshCore\s+/i;
            if (meshcorePattern.test(displayName)) {
                displayName = displayName.replace(meshcorePattern, "");
            }
            else if (displayName.toLowerCase().startsWith("meshcore")) {
                displayName = displayName.substring(8);
            }
            return `
      <div class="node-block ${online ? "" : "node-offline"}">
        <div class="node-header">
          <div class="node-left">
            <span class="status-dot ${online ? "dot-online" : "dot-offline"}"></span>
            <span class="status-text ${online ? "online" : "offline"}">${escapeHtml(online ? t("card.online") : t("card.offline"))}</span>
          </div>
          <div class="node-right">
            ${nodeCount !== null ? `<span class="count-badge clickable" data-entity="${escapeHtml(countId)}">${escapeHtml(t("card.nodes_count", { n: nodeCount }))}</span>` : ""}
          </div>
        </div>

        <div class="node-title-row">
          <span class="hub-name">${escapeHtml(t("card.hub_name", { name: displayName }))}</span>
          <span class="node-key dim clickable" data-entity="${escapeHtml(statusId !== null && statusId !== void 0 ? statusId : countId)}">(${escapeHtml(pubkey)})</span>
        </div>

        ${hwModel || firmware ? `<div class="hw-info">${[hwModel, firmware].filter(Boolean).map((s) => escapeHtml(s)).join(" • ")}</div>` : ""}

        ${battPct !== null && Number(battPct) !== 0 ? `
          <div class="bar-row">
            <span class="bar-label">${escapeHtml(t("card.battery_label"))}</span>
            <span class="bar-label-right">
              ${battV !== null && parseFloat(battV) >= 0.001 ? `<span class="clickable" data-entity="${escapeHtml(battVId)}">⚡ ${parseFloat(battV).toFixed(3)}V</span>` : ""}
              <span class="bar-val clickable" data-entity="${escapeHtml(battPctId)}" style="color:${battCol}">${escapeHtml(battPct)}%</span>
            </span>
          </div>
          ${this._progressBar(battPct, battCol)}` : ""}

        ${showRf ? `
          <div class="section-header">${escapeHtml(t("card.technical_section"))}</div>
          <div class="rf-row">
            ${freq ? `<span class="rf-chip clickable" data-entity="${escapeHtml(freqId)}">${parseFloat(freq).toFixed(3)} MHz</span>` : ""}
            ${bw ? `<span class="rf-chip clickable" data-entity="${escapeHtml(bwId)}">${escapeHtml(bw)} kHz</span>` : ""}
            ${sf ? `<span class="rf-chip clickable" data-entity="${escapeHtml(sfId)}">SF${escapeHtml(sf)}</span>` : ""}
            ${txPow ? `<span class="rf-chip clickable" data-entity="${escapeHtml(txPowId)}">${escapeHtml(txPow)} dBm</span>` : ""}
          </div>` : ""}

        ${lat !== null && lon !== null ? `
          <div class="section-header">${escapeHtml(t("card.location_section"))}</div>
          ${this._locLink(lat, lon, latId, t)}` : ""}

        ${mqttIds.length ? `
          <div class="section-header">${escapeHtml(t("card.mqtt_section"))}</div>
          <div class="mqtt-row">
            ${mqttIds.map((id) => {
            const v = this._val(id);
            const lbl = this._attr(id, "server") ||
                (this._attr(id, "friendly_name") || id)
                    .replace(/meshcore\s+\w+\s*/i, "")
                    .replace(/_/g, " ")
                    .trim();
            return `<span class="mqtt-pill ${v ? "ok" : "err"} clickable" data-entity="${escapeHtml(id)}">${escapeHtml(lbl)}</span>`;
        }).join("")}
          </div>` : ""}

        ${(this._exists(rateLimId) || this._exists(ch1VId)) ? `
          <div class="section-header">${escapeHtml(t("card.other_section"))}</div>
          <div class="chip-row">
            ${this._exists(ch1VId) ? this._chip(ch1VId, t("card.chip_ch1"), ((_f = this._val(ch1VId)) !== null && _f !== void 0 ? _f : "—") + "V") : ""}
            ${this._exists(rateLimId) ? this._chip(rateLimId, t("card.chip_rate"), ((_g = this._val(rateLimId)) !== null && _g !== void 0 ? _g : "—") + " tok") : ""}
          </div>` : ""}
      </div>
    `;
        }
        // ── Node rendering ─────────────────────────────────────────────────────────
        _renderNode(node, t) {
            var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t;
            const { name, deviceId, ePrefix, eSuffix } = node;
            const p = (m) => this._findEntityByDevice(deviceId, m, ePrefix, eSuffix);
            const nodeCfg = this._nodeCfg(name);
            // Common entities
            const statusId = (_a = p("online")) !== null && _a !== void 0 ? _a : p("status");
            const successId = p("request_successes");
            const rssiId = p("last_rssi");
            const snrId = p("last_snr");
            const pathId = p("path_length");
            const routeId = p("routing_path");
            const advertId = p("last_advert");
            const battPctId = (_d = (_c = (_b = nodeCfg.battery_entity) !== null && _b !== void 0 ? _b : p("battery_percentage")) !== null && _c !== void 0 ? _c : p("battery_level")) !== null && _d !== void 0 ? _d : p("battery");
            // const battVId   = nodeCfg.voltage_entity  ?? p("battery_voltage");
            let battVId = (_e = nodeCfg.voltage_entity) !== null && _e !== void 0 ? _e : null;
            if (!battVId) {
                battVId = p("battery_voltage");
            }
            if (!battVId && this._hass) {
                for (const [entityId, info] of Object.entries(this._hass.entities)) {
                    if (info.device_id !== deviceId)
                        continue;
                    // Match: _bat, _battery_voltage, _bat_ ale nie percentage/level
                    if (/_bat$|_battery_voltage$|_bat_/i.test(entityId) &&
                        !/percentage|level/i.test(entityId)) {
                        battVId = entityId;
                        break;
                    }
                }
            }
            const locEntityId = (_f = nodeCfg.location_entity) !== null && _f !== void 0 ? _f : null;
            const contactId = locEntityId ? null : this._contactEntity(name);
            const latId = locEntityId ? null : p("latitude");
            const lonId = locEntityId ? null : p("longitude");
            // Repeater / extras
            const sentId = p("nb_sent");
            const receivedId = p("nb_recv");
            const relayedId = p("relayed");
            const canceledId = p("canceled");
            const dupId = p("duplicate");
            const airtimeId = p("airtime_utilization");
            const rxAirtimeId = p("rx_airtime_utilization");
            const noiseId = p("noise_floor");
            const queueId = p("queue_length");
            const uptimeId = p("uptime");
            const txRateId = (_g = [p("tx_per_minute"), p("tx_rate"), p("messages_per_minute")].find((id) => this._exists(id))) !== null && _g !== void 0 ? _g : null;
            const rxRateId = (_h = [p("rx_per_minute"), p("rx_rate")].find((id) => this._exists(id))) !== null && _h !== void 0 ? _h : null;
            const status = this._val(statusId);
            const rssi = this._val(rssiId);
            const snr = this._val(snrId);
            this._val(pathId);
            const route = this._val(routeId);
            const lastAdv = this._val(advertId);
            const battPct = this._val(battPctId);
            const battV = this._val(battVId);
            const rawLat = locEntityId ? this._attr(locEntityId, "latitude")
                : contactId ? (_j = this._attr(contactId, "adv_lat")) !== null && _j !== void 0 ? _j : this._attr(contactId, "latitude")
                    : this._val(latId);
            const rawLon = locEntityId ? this._attr(locEntityId, "longitude")
                : contactId ? (_k = this._attr(contactId, "adv_lon")) !== null && _k !== void 0 ? _k : this._attr(contactId, "longitude")
                    : this._val(lonId);
            const lat = rawLat != null && parseFloat(String(rawLat)) !== 0 ? rawLat : null;
            const lon = rawLon != null && parseFloat(String(rawLon)) !== 0 ? rawLon : null;
            const locId = (_l = locEntityId !== null && locEntityId !== void 0 ? locEntityId : contactId) !== null && _l !== void 0 ? _l : latId;
            const successes = this._val(successId);
            formatLastSeen(lastAdv, t);
            // Repeater signals: airtime / rx_airtime / noise_floor entities
            // (always present on repeaters), or _neighbor_*_seen entities
            // (defense-in-depth — kept as a fallback in case the airtime/noise
            // metrics haven't been populated yet on a freshly-paired repeater).
            const isRepeater = !!(airtimeId || rxAirtimeId || noiseId) || (() => {
                var _a;
                if (!((_a = this._hass) === null || _a === void 0 ? void 0 : _a.entities))
                    return false;
                for (const [entityId, info] of Object.entries(this._hass.entities)) {
                    if (info.device_id !== deviceId)
                        continue;
                    if (/_neighbor_[0-9a-f]+_seen$/.test(entityId))
                        return true;
                }
                return false;
            })();
            const isSensor = !isRepeater && !!(p("temperature") || p("humidity") || p("illuminance"));
            // If the device has an uptime sensor (repeaters do), trust that:
            // it counts as "up" while we've heard a fresh state in the last 6 hours.
            // Otherwise fall back to request_successes / status text.
            const uptimeState = uptimeId ? (_m = this._hass) === null || _m === void 0 ? void 0 : _m.states[uptimeId] : null;
            let online;
            if (uptimeState) {
                if (["unavailable", "unknown"].includes(uptimeState.state)) {
                    online = false;
                }
                else {
                    const ts = new Date(uptimeState.last_updated).getTime();
                    online = !isNaN(ts) && (Date.now() - ts) < 6 * 3600 * 1000;
                }
            }
            else {
                online = successes !== null ? Number(successes) > 0 : isOnlineState(status);
            }
            const uptimeRaw = this._val(uptimeId);
            const uptime = formatUptime(uptimeRaw);
            const txRate = txRateId ? this._val(txRateId) : null;
            const rxRate = rxRateId ? this._val(rxRateId) : null;
            // Header badges (SF, freq, power, uptime)
            const sfEntity = p("spreading_factor");
            const freqEntity = p("frequency");
            const txPowerEntity = p("tx_power");
            const sfVal = sfEntity ? this._val(sfEntity) : null;
            const freqVal = freqEntity ? this._val(freqEntity) : null;
            const txPowerVal = txPowerEntity ? this._val(txPowerEntity) : null;
            // Node identifier
            let nodeKey = "";
            if (contactId) {
                const advId = this._attr(contactId, "adv_id");
                if (advId)
                    nodeKey = String(advId);
            }
            if (!nodeKey && statusId) {
                const advId = this._attr(statusId, "adv_id");
                if (advId)
                    nodeKey = String(advId);
            }
            if (!nodeKey && deviceId)
                nodeKey = deviceId.slice(-6);
            // Clean display name: remove leading "MeshCore " or "MeshCore"
            let displayName = name.replace(/_/g, " ");
            if (displayName.toLowerCase().startsWith("meshcore ")) {
                displayName = displayName.substring(9);
            }
            else if (displayName.toLowerCase().startsWith("meshcore")) {
                displayName = displayName.substring(8);
            }
            return `
      <div class="node-block ${online ? "" : "node-offline"}">
        <div class="node-header">
          <div class="node-left">
            <span class="status-dot ${online ? "dot-online" : "dot-offline"}"></span>
            <span class="status-text ${online ? "online" : "offline"}">${escapeHtml(online ? t("card.online") : t("card.offline"))}</span>
            ${uptime ? `<span class="node-header-badge">${escapeHtml(uptime)}</span>` : ""}
          </div>
          <div class="node-right">
            ${sfVal ? `<span class="node-header-badge">SF${escapeHtml(sfVal)}</span>` : ""}
            ${freqVal ? `<span class="node-header-badge">${parseFloat(freqVal).toFixed(3)} MHz</span>` : ""}
            ${txPowerVal ? `<span class="node-header-badge">${escapeHtml(txPowerVal)} dBm</span>` : ""}
            ${isRepeater ? `<span class="type-badge">${escapeHtml(t("card.type_repeater"))}</span>` : isSensor ? `<span class="type-badge">${escapeHtml(t("card.type_sensor"))}</span>` : ""}
          </div>
        </div>

        <div class="node-title-row">
          <span class="node-name">${escapeHtml(displayName)}</span>
          ${nodeKey ? `<span class="node-key dim clickable" data-entity="${escapeHtml((_o = contactId !== null && contactId !== void 0 ? contactId : statusId) !== null && _o !== void 0 ? _o : "")}">(${escapeHtml(nodeKey)})</span>` : ""}
        </div>

        ${route && !["unknown", "unavailable"].includes(route) ? `<div class="node-route">↝ ${escapeHtml(route)}</div>` : ""}

        <!-- RSSI / SNR row -->
        ${(rssi !== null || snr !== null) ? `
          <div class="signal-row">
            ${rssi !== null ? `<div class="signal-item"><span class="signal-label">${escapeHtml(t("card.rssi_label"))}</span><span class="signal-value clickable" data-entity="${escapeHtml(rssiId)}">${escapeHtml(rssi)} dBm</span></div>` : ""}
            ${snr !== null ? `<div class="signal-item"><span class="signal-label">${escapeHtml(t("card.snr_label"))}</span><span class="signal-value clickable" data-entity="${escapeHtml(snrId)}">${escapeHtml(snr)} dB</span></div>` : ""}
          </div>` : ""}

        <!-- Battery -->
        
        ${battPct !== null && Number(battPct) !== 0 ? `
          <div class="bar-row">
            <span class="bar-label">${escapeHtml(t("card.battery_label"))}</span>
            <span class="bar-label-right">
              ${battV !== null && parseFloat(String(battV)) >= 0.001 ? `<span class="clickable" data-entity="${escapeHtml(battVId)}">⚡ ${parseFloat(String(battV)).toFixed(3)}V</span>` : ""}
              <span class="bar-val clickable" data-entity="${escapeHtml(battPctId)}" style="color:${batteryColor(battPct)}">${escapeHtml(battPct)}%</span>
            </span>
          </div>
          ${this._progressBar(battPct, batteryColor(battPct))}` : ""}

        ${battV !== null && parseFloat(String(battV)) >= 0.001 && (battPct === null || Number(battPct) === 0) ? `
          <div class="node-chip-row">
            ${this._chip(battVId, "⚡ ", parseFloat(String(battV)).toFixed(3) + "V")}
          </div>` : ""}

        <!-- Traffic section (sent/received) -->
        ${(this._exists(sentId) || this._exists(receivedId)) ? `
          <div class="section-header">${escapeHtml(t("card.traffic_section"))}</div>
          <div class="traffic-grid">
            ${this._exists(sentId) ? `
              <div class="traffic-item">
                <span class="traffic-label">${escapeHtml(t("card.traffic_sent"))}</span>
                <span class="traffic-value clickable" data-entity="${escapeHtml(sentId)}">${escapeHtml((_p = this._val(sentId)) !== null && _p !== void 0 ? _p : "—")}</span>
              </div>` : ""}
            ${this._exists(receivedId) ? `
              <div class="traffic-item">
                <span class="traffic-label">${escapeHtml(t("card.traffic_received"))}</span>
                <span class="traffic-value clickable" data-entity="${escapeHtml(receivedId)}">${escapeHtml((_q = this._val(receivedId)) !== null && _q !== void 0 ? _q : "—")}</span>
              </div>` : ""}
          </div>` : ""}

        <!-- Other traffic stats (relayed, canceled, duplicate) -->
        ${(this._exists(relayedId) || this._exists(canceledId) || this._exists(dupId)) ? `
          <div class="advanced-chips">
            ${this._exists(relayedId) ? `<span class="advanced-chip clickable" data-entity="${escapeHtml(relayedId)}">↺ ${escapeHtml(t("card.traffic_relayed"))}: ${escapeHtml((_r = this._val(relayedId)) !== null && _r !== void 0 ? _r : "—")}</span>` : ""}
            ${this._exists(canceledId) ? `<span class="advanced-chip clickable" data-entity="${escapeHtml(canceledId)}">✗ ${escapeHtml(t("card.traffic_canceled"))}: ${escapeHtml((_s = this._val(canceledId)) !== null && _s !== void 0 ? _s : "—")}</span>` : ""}
            ${this._exists(dupId) ? `<span class="advanced-chip clickable" data-entity="${escapeHtml(dupId)}">↻ ${escapeHtml(t("card.traffic_duplicate"))}: ${escapeHtml((_t = this._val(dupId)) !== null && _t !== void 0 ? _t : "—")}</span>` : ""}
          </div>` : ""}

        <!-- Advanced repeater stats (airtime, noise, queue, rates) -->
        ${(isRepeater && (this._exists(airtimeId) || this._exists(rxAirtimeId) || this._exists(noiseId) || this._exists(queueId) || txRate || rxRate)) ? `
          <div class="advanced-chips">
            ${this._exists(airtimeId) ? `<span class="advanced-chip clickable" data-entity="${escapeHtml(airtimeId)}">📡 TX air: ${escapeHtml(this._val(airtimeId))}%</span>` : ""}
            ${this._exists(rxAirtimeId) ? `<span class="advanced-chip clickable" data-entity="${escapeHtml(rxAirtimeId)}">📡 RX air: ${escapeHtml(this._val(rxAirtimeId))}%</span>` : ""}
            ${this._exists(noiseId) ? `<span class="advanced-chip clickable" data-entity="${escapeHtml(noiseId)}">🔊 Noise: ${escapeHtml(this._val(noiseId))} dBm</span>` : ""}
            ${this._exists(queueId) ? `<span class="advanced-chip clickable" data-entity="${escapeHtml(queueId)}">📥 Queue: ${escapeHtml(this._val(queueId))}</span>` : ""}
            ${txRate ? `<span class="advanced-chip clickable" data-entity="${escapeHtml(txRateId)}">📤 TX/min: ${escapeHtml(txRate)}</span>` : ""}
            ${rxRate ? `<span class="advanced-chip clickable" data-entity="${escapeHtml(rxRateId)}">📥 RX/min: ${escapeHtml(rxRate)}</span>` : ""}
          </div>` : ""}

        <!-- Location -->
        ${lat !== null && lon !== null ? `
          <div class="section-header">${escapeHtml(t("card.location_section"))}</div>
          ${this._locLink(lat, lon, locId, t)}` : ""}

        <!-- Telemetry (sensors) -->
        ${(() => {
            var _a, _b, _c, _d;
            const tempId = (_a = nodeCfg.temperature_entity) !== null && _a !== void 0 ? _a : null;
            const humidId = (_b = nodeCfg.humidity_entity) !== null && _b !== void 0 ? _b : null;
            const illumId = (_c = nodeCfg.illuminance_entity) !== null && _c !== void 0 ? _c : null;
            const pressId = (_d = nodeCfg.pressure_entity) !== null && _d !== void 0 ? _d : null;
            const teleCells = [
                { label: t("card.telemetry_temp"), id: tempId, unit: "°C" },
                { label: t("card.telemetry_humidity"), id: humidId, unit: "%" },
                { label: t("card.telemetry_lux"), id: illumId, unit: " lx" },
                { label: t("card.telemetry_pressure"), id: pressId, unit: " hPa" },
            ].filter(c => this._exists(c.id));
            if (teleCells.length === 0)
                return "";
            return `
            <div class="section-header">${escapeHtml(t("card.telemetry_section"))}</div>
            <div class="chip-row">
              ${teleCells.map(c => { var _a; return this._chip(c.id, c.label + " ", ((_a = this._val(c.id)) !== null && _a !== void 0 ? _a : "—") + c.unit); }).join("")}
            </div>`;
        })()}

        <!-- Neighbors -->
        ${this._renderNeighbors(node, t)}
      </div>`;
        }
        _renderNeighbors(node, t) {
            const neighbors = this._getNeighbors(node.deviceId);
            const neighborsWithSnr = neighbors.filter(n => n.snr !== null && !isNaN(parseFloat(n.snr)));
            if (neighborsWithSnr.length === 0) {
                return `
        <div class="neighbors-section">
          <div class="neighbors-header">
            <span>${escapeHtml(t("card.neighbors_label") || "Neighbors")}</span>
            <span class="count-badge">${neighborsWithSnr.length}</span>
          </div>
          <div style="font-size: 11px; color: var(--secondary-text-color); text-align: center; padding: 8px;">
            ${escapeHtml(t("card.no_neighbors_info") || "No information about neighbors")}
          </div>
        </div>
      `;
            }
            const neighborRows = neighborsWithSnr.map(n => {
                const snr = parseFloat(n.snr).toFixed(1);
                const snrClass = this._getSnrClass(snr);
                this._snrDescription(parseFloat(n.snr), t);
                const timeString = this._formatNeighborLastSeen(n.lastSeen);
                const rawSeen = n.rawSeen || null;
                const lastSeenLabel = t("card.neighbor_last_seen") || "Last seen";
                const contactsLabel = t("card.neighbor_contacts") || "Connections (48h)";
                return `
        <div class="neighbor-row">
          <div class="neighbor-main">
            <span class="neighbor-name ${n.contactEntityId ? 'clickable' : ''}" 
              ${n.contactEntityId ? `data-entity="${escapeHtml(n.contactEntityId)}"` :
                (n.snrId ? `data-entity="${escapeHtml(n.snrId)}"` : '')}>
              ${escapeHtml(n.name)}
            </span>
            <span class="neighbor-snr ${snrClass} clickable" 
                data-entity="${escapeHtml(n.snrId || '')}">📡 ${escapeHtml(snr)} dB</span>
          </div>
          <div class="neighbor-stats">
            <span class="neighbor-stat">🕒 ${escapeHtml(lastSeenLabel)}: ${escapeHtml(timeString)}</span>
            ${rawSeen ? `<span class="neighbor-stat">🔗 ${escapeHtml(contactsLabel)}: ${escapeHtml(rawSeen)}x</span>` : ""}
          </div>
        </div>
      `;
            }).join('');
            return `
      <div class="neighbors-section">
        <div class="neighbors-header">
          <span>${escapeHtml(t("card.neighbors_label") || "Neighbors")}</span>
          <span class="count-badge" style="font-size:10px">${neighborsWithSnr.length}</span>
        </div>
        <div class="neighbors-list">
          ${neighborRows}
        </div>
      </div>
    `;
        }
        // ── Main render ────────────────────────────────────────────────────────────
        _render() {
            var _a, _b, _c, _d, _e;
            if (!this._hass || !this._config)
                return;
            const t = makeLocalize((_c = (_a = this._hass.language) !== null && _a !== void 0 ? _a : (_b = this._hass.locale) === null || _b === void 0 ? void 0 : _b.language) !== null && _c !== void 0 ? _c : "en");
            const allHubs = this._discoverHubs();
            if (!allHubs.length) {
                this._setBody(`<div class="empty">${t("card.empty_hubs")}</div>`);
                return;
            }
            const visibleHubs = allHubs.filter((h) => this._hubCfg(h.pubkey).enabled !== false);
            const nodesOrder = (_e = (_d = this._config) === null || _d === void 0 ? void 0 : _d.nodes_order) !== null && _e !== void 0 ? _e : [];
            const nodes = this._discoverNodes()
                .filter((n) => this._nodeCfg(n.name).enabled !== false)
                .sort((a, b) => {
                const ia = nodesOrder.indexOf(a.name);
                const ib = nodesOrder.indexOf(b.name);
                if (ia === -1 && ib === -1)
                    return 0;
                if (ia === -1)
                    return 1;
                if (ib === -1)
                    return -1;
                return ia - ib;
            });
            const hubsHtml = visibleHubs.length
                ? `<div class="section-label">${t("card.section_hubs")}</div>` +
                    visibleHubs.map((hub) => this._renderHub(hub, t)).join("")
                : "";
            const nodesHtml = nodes.length
                ? `<div class="nodes-section">
          <div class="section-label">${t("card.section_nodes")}</div>
          ${nodes.map((n) => this._renderNode(n, t)).join("")}
         </div>`
                : "";
            this._setBody(hubsHtml + nodesHtml ||
                `<div class="empty">All hubs and nodes are hidden.</div>`);
        }
        _setBody(body) {
            var _a, _b;
            const constrained = !!((_b = (_a = this._config) === null || _a === void 0 ? void 0 : _a.grid_options) === null || _b === void 0 ? void 0 : _b.rows);
            const cls = constrained ? " class=\"grid-rows\"" : "";
            this.shadowRoot.innerHTML = `<style>${STYLES}</style><ha-card${cls}>${body}</ha-card>`;
            if (constrained)
                this._scheduleTrim(".node-block");
        }
        _scheduleTrim(rowSelector) {
            if (this._trimTimer !== null)
                cancelAnimationFrame(this._trimTimer);
            this.style.opacity = "0";
            this._trimTimer = requestAnimationFrame(() => {
                var _a;
                this._trimTimer = null;
                const card = this.shadowRoot.querySelector("ha-card");
                const h = (_a = card === null || card === void 0 ? void 0 : card.clientHeight) !== null && _a !== void 0 ? _a : 0;
                if (card && h) {
                    for (const el of Array.from(card.querySelectorAll(rowSelector))) {
                        el.style.visibility = el.offsetTop + el.offsetHeight > h ? "hidden" : "";
                    }
                }
                this.style.opacity = "";
            });
        }
        getCardSize() {
            return 5;
        }
        static getConfigElement() {
            return document.createElement("meshcore-card-editor");
        }
        static getStubConfig() {
            return {};
        }
    }

    const NODE_EDITOR_STYLES = `
  .node-list { display: flex; flex-direction: column; gap: 4px; padding: 8px 0; }
  .node-list-label { font-size: 12px; font-weight: 500; color: var(--secondary-text-color);
    text-transform: uppercase; letter-spacing: 0.05em; padding: 4px 16px 0; }
  .node-row { display: flex; align-items: flex-start; gap: 4px;
    background: var(--card-background-color, var(--ha-card-background));
    border: 1px solid var(--divider-color); border-radius: 8px; overflow: hidden; }
  .node-row.drag-over { outline: 2px solid var(--primary-color); }
  .drag-handle { flex-shrink: 0; padding: 14px 4px 0 8px;
    color: var(--secondary-text-color); cursor: grab; touch-action: none; }
  .drag-handle:active { cursor: grabbing; }
  .node-panel { flex: 1; min-width: 0; }
`;
    class MeshcoreCardEditor extends HTMLElement {
        constructor() {
            super(...arguments);
            this._discoveryFp = "";
            this._hubForm = null;
            this._nodeList = null;
            this._nodeForms = new Map();
            this._expandedNodes = new Set();
        }
        setConfig(config) {
            this._config = { ...config };
            this._renderEditor();
        }
        set hass(hass) {
            this._hass = hass;
            if (this._hubForm)
                this._hubForm.hass = hass;
            for (const form of this._nodeForms.values())
                form.hass = hass;
            const hubs = this._discoverHubs();
            const nodes = this._discoverNodes();
            const fp = hubs.map((h) => h.pubkey).join(",") + "|" + nodes.map((n) => n.name).join(",");
            if (fp !== this._discoveryFp) {
                this._discoveryFp = fp;
                this._renderEditor();
            }
        }
        // ── Discovery ──────────────────────────────────────────────────────────────
        _discoverHubs() {
            if (!this._hass)
                return [];
            return discoverHubs(this._hass).map((h) => ({ ...h, name: h.name.replace(/_/g, " ") }));
        }
        _discoverNodes() {
            if (!this._hass)
                return [];
            return discoverNodes(this._hass);
        }
        // ── Config helpers ─────────────────────────────────────────────────────────
        _getCfgObj(kind, key) {
            var _a, _b, _c, _d;
            const map = kind === "hub" ? ((_b = (_a = this._config) === null || _a === void 0 ? void 0 : _a.hubs) !== null && _b !== void 0 ? _b : {}) : ((_d = (_c = this._config) === null || _c === void 0 ? void 0 : _c.nodes) !== null && _d !== void 0 ? _d : {});
            const v = map[key];
            if (v && typeof v === "object")
                return { ...v };
            return { enabled: v !== false };
        }
        _dispatchConfig(cfg) {
            this._config = cfg;
            this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: cfg } }));
        }
        // ── Hub schema / data ──────────────────────────────────────────────────────
        _hubSchema(hubs) {
            var _a, _b, _c, _d, _e;
            const t = makeLocalize((_e = (_b = (_a = this._hass) === null || _a === void 0 ? void 0 : _a.language) !== null && _b !== void 0 ? _b : (_d = (_c = this._hass) === null || _c === void 0 ? void 0 : _c.locale) === null || _d === void 0 ? void 0 : _d.language) !== null && _e !== void 0 ? _e : "en");
            const dcSel = (ids, dc) => (ids.length
                ? { entity: { include_entities: ids, device_class: dc } }
                : { entity: { domain: "sensor", device_class: dc } });
            return hubs.map((h) => {
                var _a, _b;
                const ids = Object.keys((_b = (_a = this._hass) === null || _a === void 0 ? void 0 : _a.states) !== null && _b !== void 0 ? _b : {}).filter((id) => id.includes(h.pubkey));
                return {
                    type: "expandable",
                    name: `hub__${h.pubkey}`,
                    title: t("editor.hub_section_title", { name: h.name, key: h.pubkey }),
                    schema: [
                        { name: "enabled", label: t("editor.show_this_hub"), selector: { boolean: {} } },
                        { name: "battery_entity", label: t("editor.battery_entity"), selector: dcSel(ids, "battery") },
                        { name: "voltage_entity", label: t("editor.voltage_entity"), selector: dcSel(ids, "voltage") },
                    ],
                };
            });
        }
        _hubData(hubs) {
            var _a, _b;
            const data = {};
            for (const hub of hubs) {
                const cfg = this._getCfgObj("hub", hub.pubkey);
                data[`hub__${hub.pubkey}`] = {
                    enabled: cfg.enabled !== false,
                    battery_entity: (_a = cfg.battery_entity) !== null && _a !== void 0 ? _a : null,
                    voltage_entity: (_b = cfg.voltage_entity) !== null && _b !== void 0 ? _b : null,
                };
            }
            return data;
        }
        // ── Node schema / data ─────────────────────────────────────────────────────
        _nodeSchema(n) {
            var _a, _b, _c, _d, _e, _f, _g;
            const t = makeLocalize((_e = (_b = (_a = this._hass) === null || _a === void 0 ? void 0 : _a.language) !== null && _b !== void 0 ? _b : (_d = (_c = this._hass) === null || _c === void 0 ? void 0 : _c.locale) === null || _d === void 0 ? void 0 : _d.language) !== null && _e !== void 0 ? _e : "en");
            const meshcoreIds = ((_f = this._hass) === null || _f === void 0 ? void 0 : _f.entities)
                ? Object.entries(this._hass.entities)
                    .filter(([, info]) => info.platform === "meshcore")
                    .map(([id]) => id)
                : [];
            const ids = ((_g = this._hass) === null || _g === void 0 ? void 0 : _g.entities)
                ? Object.entries(this._hass.entities)
                    .filter(([, info]) => info.device_id === n.deviceId)
                    .map(([id]) => id)
                : [];
            // Strict device_class filter for well-standardised entities
            const dcSel = (dc) => (ids.length
                ? { entity: { include_entities: ids, device_class: dc } }
                : { entity: { domain: "sensor", device_class: dc } });
            // Device-scoped selector without device_class — for sensors that may only have state_class: measurement
            const devSel = ids.length
                ? { entity: { include_entities: ids } }
                : { entity: { domain: "sensor" } };
            const locSel = meshcoreIds.length
                ? { entity: { include_entities: meshcoreIds } }
                : { entity: { domain: "sensor" } };
            return [
                { name: "enabled", label: t("editor.show_this_node"), selector: { boolean: {} } },
                { name: "battery_entity", label: t("editor.battery_entity"), selector: dcSel("battery") },
                { name: "voltage_entity", label: t("editor.voltage_entity"), selector: dcSel("voltage") },
                { name: "location_entity", label: t("editor.location_entity"), selector: locSel },
                { name: "temperature_entity", label: t("editor.temperature_entity"), selector: devSel },
                { name: "humidity_entity", label: t("editor.humidity_entity"), selector: devSel },
                { name: "illuminance_entity", label: t("editor.illuminance_entity"), selector: devSel },
                { name: "pressure_entity", label: t("editor.pressure_entity"), selector: devSel },
            ];
        }
        _nodeData(n) {
            var _a, _b, _c, _d, _e, _f, _g;
            const cfg = this._getCfgObj("node", n.name);
            return {
                enabled: cfg.enabled !== false,
                battery_entity: (_a = cfg.battery_entity) !== null && _a !== void 0 ? _a : null,
                voltage_entity: (_b = cfg.voltage_entity) !== null && _b !== void 0 ? _b : null,
                location_entity: (_c = cfg.location_entity) !== null && _c !== void 0 ? _c : null,
                temperature_entity: (_d = cfg.temperature_entity) !== null && _d !== void 0 ? _d : null,
                humidity_entity: (_e = cfg.humidity_entity) !== null && _e !== void 0 ? _e : null,
                illuminance_entity: (_f = cfg.illuminance_entity) !== null && _f !== void 0 ? _f : null,
                pressure_entity: (_g = cfg.pressure_entity) !== null && _g !== void 0 ? _g : null,
            };
        }
        _nodeFormDataToConfig(name, d) {
            var _a, _b;
            const obj = { enabled: d["enabled"] !== false };
            if (d["battery_entity"])
                obj.battery_entity = d["battery_entity"];
            if (d["voltage_entity"])
                obj.voltage_entity = d["voltage_entity"];
            if (d["location_entity"])
                obj.location_entity = d["location_entity"];
            if (d["temperature_entity"])
                obj.temperature_entity = d["temperature_entity"];
            if (d["humidity_entity"])
                obj.humidity_entity = d["humidity_entity"];
            if (d["illuminance_entity"])
                obj.illuminance_entity = d["illuminance_entity"];
            if (d["pressure_entity"])
                obj.pressure_entity = d["pressure_entity"];
            this._dispatchConfig({
                ...this._config,
                nodes: { ...((_b = (_a = this._config) === null || _a === void 0 ? void 0 : _a.nodes) !== null && _b !== void 0 ? _b : {}), [name]: obj },
            });
        }
        // ── Render ─────────────────────────────────────────────────────────────────
        _renderEditor() {
            var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r;
            if (!this._config)
                return;
            const hubs = this._discoverHubs();
            const nodes = this._discoverNodes();
            if (!hubs.length) {
                (_a = this._hubForm) === null || _a === void 0 ? void 0 : _a.remove();
                this._hubForm = null;
                (_b = this._nodeList) === null || _b === void 0 ? void 0 : _b.remove();
                this._nodeList = null;
                this._nodeForms.clear();
                if (!this.querySelector("ha-alert")) {
                    while (this.lastChild)
                        this.removeChild(this.lastChild);
                    const t = makeLocalize((_g = (_d = (_c = this._hass) === null || _c === void 0 ? void 0 : _c.language) !== null && _d !== void 0 ? _d : (_f = (_e = this._hass) === null || _e === void 0 ? void 0 : _e.locale) === null || _f === void 0 ? void 0 : _f.language) !== null && _g !== void 0 ? _g : "en");
                    const alert = document.createElement("ha-alert");
                    alert.alertType = "info";
                    alert.textContent = t("editor.no_hubs_detected");
                    this.appendChild(alert);
                }
                return;
            }
            (_h = this.querySelector("ha-alert")) === null || _h === void 0 ? void 0 : _h.remove();
            // ── Hub form ───────────────────────────────────────────────────────────
            if (!this._hubForm) {
                this._hubForm = document.createElement("ha-form");
                this._hubForm.computeLabel = (s) => { var _a, _b; return (_b = (_a = ("label" in s ? s.label : undefined)) !== null && _a !== void 0 ? _a : ("title" in s ? s.title : undefined)) !== null && _b !== void 0 ? _b : s.name; };
                this._hubForm.addEventListener("value-changed", (e) => {
                    var _a, _b;
                    const value = e.detail.value;
                    const h = this._discoverHubs();
                    const cfg = { ...this._config };
                    for (const hub of h) {
                        const d = ((_a = value[`hub__${hub.pubkey}`]) !== null && _a !== void 0 ? _a : {});
                        const obj = { enabled: d["enabled"] !== false };
                        if (d["battery_entity"])
                            obj.battery_entity = d["battery_entity"];
                        if (d["voltage_entity"])
                            obj.voltage_entity = d["voltage_entity"];
                        cfg.hubs = { ...((_b = cfg.hubs) !== null && _b !== void 0 ? _b : {}), [hub.pubkey]: obj };
                    }
                    this._dispatchConfig(cfg);
                });
                this.appendChild(this._hubForm);
            }
            this._hubForm.hass = this._hass;
            this._hubForm.schema = this._hubSchema(hubs);
            this._hubForm.data = this._hubData(hubs);
            // ── Node list ──────────────────────────────────────────────────────────
            if (!this.querySelector("style.node-editor-styles")) {
                const style = document.createElement("style");
                style.className = "node-editor-styles";
                style.textContent = NODE_EDITOR_STYLES;
                this.appendChild(style);
            }
            if (!this._nodeList) {
                this._nodeList = document.createElement("div");
                this._nodeList.className = "node-list";
                const t = makeLocalize((_o = (_k = (_j = this._hass) === null || _j === void 0 ? void 0 : _j.language) !== null && _k !== void 0 ? _k : (_m = (_l = this._hass) === null || _l === void 0 ? void 0 : _l.locale) === null || _m === void 0 ? void 0 : _m.language) !== null && _o !== void 0 ? _o : "en");
                if (nodes.length > 1) {
                    const label = document.createElement("div");
                    label.className = "node-list-label";
                    label.textContent = t("editor.node_order_label");
                    this._nodeList.prepend(label);
                }
                this.appendChild(this._nodeList);
            }
            const order = (_q = (_p = this._config) === null || _p === void 0 ? void 0 : _p.nodes_order) !== null && _q !== void 0 ? _q : [];
            const sortedNodes = [...nodes].sort((a, b) => {
                const ia = order.indexOf(a.name);
                const ib = order.indexOf(b.name);
                return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
            });
            // Remove rows for nodes that no longer exist
            for (const name of [...this._nodeForms.keys()]) {
                if (!nodes.find((n) => n.name === name)) {
                    (_r = this._nodeList.querySelector(`[data-name="${CSS.escape(name)}"]`)) === null || _r === void 0 ? void 0 : _r.remove();
                    this._nodeForms.delete(name);
                }
            }
            // Build/update rows in sorted order
            for (const node of sortedNodes) {
                let row = this._nodeList.querySelector(`.node-row[data-name="${CSS.escape(node.name)}"]`);
                if (!row) {
                    row = this._createNodeRow(node);
                }
                // Ensure expansion panel reflects tracked expanded state
                const panel = row.querySelector("ha-expansion-panel");
                if (panel)
                    panel.expanded = this._expandedNodes.has(node.name);
                // Update form schema/data
                const form = this._nodeForms.get(node.name);
                form.hass = this._hass;
                form.schema = this._nodeSchema(node);
                form.data = this._nodeData(node);
                // Move to end to match sorted order (no-op if already in order)
                this._nodeList.appendChild(row);
            }
        }
        _createNodeRow(node) {
            const row = document.createElement("div");
            row.className = "node-row";
            row.dataset["name"] = node.name;
            // Drag handle
            const handle = document.createElement("ha-icon");
            handle.className = "drag-handle";
            handle.icon = "mdi:drag-vertical";
            row.appendChild(handle);
            // Expansion panel
            const panel = document.createElement("ha-expansion-panel");
            panel.className = "node-panel";
            panel.setAttribute("header", node.name.replace(/_/g, " "));
            panel.expanded = this._expandedNodes.has(node.name);
            panel.addEventListener("expanded-changed", (e) => {
                const expanded = e.detail.value;
                if (expanded)
                    this._expandedNodes.add(node.name);
                else
                    this._expandedNodes.delete(node.name);
            });
            // Per-node ha-form inside the panel
            const form = document.createElement("ha-form");
            form.hass = this._hass;
            form.schema = this._nodeSchema(node);
            form.data = this._nodeData(node);
            form.computeLabel = (s) => { var _a; return (_a = ("label" in s ? s.label : undefined)) !== null && _a !== void 0 ? _a : s.name; };
            form.addEventListener("value-changed", (e) => {
                e.stopPropagation(); // prevent bubbling into hub form
                const value = e.detail.value;
                this._nodeFormDataToConfig(node.name, value);
            });
            this._nodeForms.set(node.name, form);
            panel.appendChild(form);
            row.appendChild(panel);
            // Drag-and-drop on the row (only initiated from handle)
            row.setAttribute("draggable", "true");
            row.addEventListener("dragstart", (e) => {
                var _a;
                if (!e.target.closest(".drag-handle")) {
                    e.preventDefault();
                    return;
                }
                row.style.opacity = "0.4";
                (_a = e.dataTransfer) === null || _a === void 0 ? void 0 : _a.setData("text/plain", node.name);
            });
            row.addEventListener("dragend", () => { row.style.opacity = ""; this._clearDragOver(); });
            row.addEventListener("dragover", (e) => { e.preventDefault(); row.classList.add("drag-over"); });
            row.addEventListener("dragleave", () => row.classList.remove("drag-over"));
            row.addEventListener("drop", (e) => {
                var _a, _b;
                e.preventDefault();
                const fromName = (_b = (_a = e.dataTransfer) === null || _a === void 0 ? void 0 : _a.getData("text/plain")) !== null && _b !== void 0 ? _b : "";
                if (!fromName || fromName === node.name)
                    return;
                this._reorder(fromName, node.name);
            });
            return row;
        }
        _clearDragOver() {
            var _a;
            (_a = this._nodeList) === null || _a === void 0 ? void 0 : _a.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
        }
        _reorder(fromName, toName) {
            var _a, _b;
            const nodes = this._discoverNodes();
            const order = (_b = (_a = this._config) === null || _a === void 0 ? void 0 : _a.nodes_order) !== null && _b !== void 0 ? _b : nodes.map((n) => n.name);
            nodes.map((n) => n.name).map((name) => order.includes(name) ? name : name);
            // Build full order list ensuring all nodes are present
            const allNames = nodes.map((n) => n.name);
            const current = allNames.sort((a, b) => {
                const ia = order.indexOf(a);
                const ib = order.indexOf(b);
                return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
            });
            const from = current.indexOf(fromName);
            const to = current.indexOf(toName);
            if (from === -1 || to === -1)
                return;
            const newOrder = [...current];
            const [moved] = newOrder.splice(from, 1);
            newOrder.splice(to, 0, moved);
            this._dispatchConfig({ ...this._config, nodes_order: newOrder });
        }
    }

    const CONTACT_STYLES = `
  .contact-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .contact-row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    border-radius: 18px;
    background: rgba(128, 128, 128, 0.04);
    backdrop-filter: blur(4px);
    border: 1px solid rgba(128, 128, 128, 0.1);
    transition: transform 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
    cursor: pointer;
  }
  .contact-row:hover {
    transform: translateY(-1px);
    background: rgba(128, 128, 128, 0.07);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  }

  .contact-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    color: var(--secondary-text-color);
    background: rgba(128, 128, 128, 0.05);
    border-radius: 50%;
  }
  .contact-icon ha-icon {
    --mdc-icon-size: 20px;
  }
  .contact-icon img {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    object-fit: cover;
  }

  .contact-info {
    flex: 1;
    min-width: 0;
  }

  .contact-header {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .contact-name {
    font-weight: 600;
    font-size: 0.95rem;
    text-transform: capitalize;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--primary-text-color);
  }

  .contact-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 4px;
    font-size: 11px;
    color: var(--secondary-text-color);
    opacity: 0.7;
  }

  .meta-loc {
    color: var(--mesh-blue);
    text-decoration: none;
    font-weight: 500;
    transition: opacity 0.2s;
  }
  .meta-loc:hover {
    opacity: 0.7;
  }

  .contact-right {
    display: flex;
    align-items: center;
    flex-shrink: 0;
  }

  /* Status dot – taka sama jak dla węzłów */
  .status-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    display: inline-block;
    transition: box-shadow 0.3s ease;
  }
  .dot-online {
    background: var(--mesh-green);
    box-shadow: 0 0 8px rgba(74, 222, 128, 0.6);
    animation: contact-pulse-glow 2s ease-in-out infinite;
  }
  .dot-offline {
    background: var(--secondary-text-color);
    opacity: 0.4;
  }

  @keyframes contact-pulse-glow {
    0%, 100% { box-shadow: 0 0 4px rgba(74, 222, 128, 0.4); }
    50% { box-shadow: 0 0 12px rgba(74, 222, 128, 0.8); }
  }

  /* Typ badge – taki sam jak dla węzłów */
  .type-badge {
    font-size: 10px;
    color: var(--mesh-orange);
    background: transparent;
    padding: 2px 8px;
    border-radius: 12px;
    font-weight: 600;
    border: 1px solid rgba(251, 146, 60, 0.3);
    transition: all 0.2s ease;
  }
  .type-badge:hover {
    transform: translateY(-1px);
  }

  .dim {
    color: var(--secondary-text-color);
    opacity: 0.5;
  }
`;
    const DEFAULT_MAX_AGE_DAYS = 7;
    class MeshcoreContactCard extends HTMLElement {
        constructor() {
            super();
            this._fp = null;
            this._lastRender = 0;
            this._renderTimer = null;
            this._trimTimer = null;
            this.attachShadow({ mode: "open" });
            this.shadowRoot.addEventListener("click", (e) => {
                const el = e.target.closest("[data-entity]");
                if (el === null || el === void 0 ? void 0 : el.dataset["entity"]) {
                    const event = new Event("hass-more-info", { bubbles: true, composed: true });
                    event.detail = {
                        entityId: el.dataset["entity"],
                    };
                    this.dispatchEvent(event);
                }
            });
        }
        setConfig(config) {
            this._config = config;
            this._fp = null;
            this._render();
        }
        set hass(hass) {
            this._hass = hass;
            const fp = Object.entries(hass.states)
                .filter(([id]) => /^binary_sensor\.meshcore_.*_contact$/.test(id))
                .map(([id, s]) => `${id}=${s.state}@${s.last_changed}`)
                .join("|");
            if (fp === this._fp)
                return;
            this._fp = fp;
            const now = Date.now();
            if (now - this._lastRender >= 10000) {
                this._lastRender = now;
                this._render();
            }
            else if (!this._renderTimer) {
                const delay = 10000 - (now - this._lastRender);
                this._renderTimer = setTimeout(() => {
                    this._renderTimer = null;
                    this._lastRender = Date.now();
                    this._render();
                }, delay);
            }
        }
        _discoverContacts(t) {
            var _a, _b;
            if (!this._hass)
                return [];
            const maxAgeDays = (_b = (_a = this._config) === null || _a === void 0 ? void 0 : _a.max_contact_age_days) !== null && _b !== void 0 ? _b : DEFAULT_MAX_AGE_DAYS;
            const cutoff = Date.now() / 1000 - maxAgeDays * 86400;
            return Object.entries(this._hass.states)
                .filter(([id]) => /^binary_sensor\.meshcore_.*_contact$/.test(id))
                .map(([entityId, state]) => {
                var _a, _b, _c;
                const a = state.attributes;
                const now = Date.now() / 1000;
                const rawAdvert = Number((_a = a["last_advert"]) !== null && _a !== void 0 ? _a : 0);
                const lastAdvert = rawAdvert > 0 && rawAdvert <= now
                    ? rawAdvert
                    : state.last_updated ? new Date(state.last_updated).getTime() / 1000 : 0;
                const rawLat = (_b = a["adv_lat"]) !== null && _b !== void 0 ? _b : a["latitude"];
                const rawLon = (_c = a["adv_lon"]) !== null && _c !== void 0 ? _c : a["longitude"];
                const lat = rawLat != null && rawLat !== "" ? parseFloat(String(rawLat)) : null;
                const lon = rawLon != null && rawLon !== "" ? parseFloat(String(rawLon)) : null;
                return {
                    entityId,
                    advName: String(a["adv_name"] || entityId),
                    nodeType: String(a["node_type_str"] || ""),
                    lastAdvert,
                    timeSince: formatLastSeen(lastAdvert || null, t),
                    icon: String(a["icon"] || "mdi:account"),
                    picture: a["entity_picture"] ? String(a["entity_picture"]) : null,
                    lat: lat !== null && !isNaN(lat) && lat !== 0 ? lat : null,
                    lon: lon !== null && !isNaN(lon) && lon !== 0 ? lon : null,
                    unknownLocation: rawLat != null && rawLon != null && (parseFloat(String(rawLat)) === 0 || parseFloat(String(rawLon)) === 0),
                    online: !["stale", "off", "unavailable", "unknown"].includes(state.state),
                };
            })
                .filter((c) => c.lastAdvert >= cutoff)
                .sort((a, b) => b.lastAdvert - a.lastAdvert);
        }
        _renderRow(c, t) {
            const mapUrl = c.lat !== null && c.lon !== null
                ? `https://analyzer.letsmesh.net/map?lat=${c.lat.toFixed(5)}&long=${c.lon.toFixed(5)}&zoom=10`
                : null;
            // entity_picture URLs and icon names come from HA contact attributes,
            // which the meshcore integration sources unsanitized from the mesh.
            // Reject anything that isn't a same-origin / http(s) image URL or a
            // simple mdi-style icon name to avoid javascript:/data: schemes and
            // attribute breakout via quotes.
            const safePicture = c.picture && /^(?:https?:\/\/|\/)/i.test(c.picture) ? c.picture : null;
            const safeIcon = /^[a-z0-9_-]+:[a-z0-9_-]+$/i.test(c.icon) ? c.icon : "mdi:account";
            return `
      <div class="contact-row" data-entity="${escapeHtml(c.entityId)}">
        <div class="contact-icon">
          ${safePicture
            ? `<img src="${escapeHtml(safePicture)}" alt="">`
            : `<ha-icon icon="${escapeHtml(safeIcon)}"></ha-icon>`}
        </div>
        <div class="contact-info">
          <div class="contact-header">
            <span class="contact-name">${escapeHtml(c.advName)}</span>
            ${c.nodeType ? `<span class="type-badge">${escapeHtml(c.nodeType)}</span>` : ""}
          </div>
          <div class="contact-meta">
            ${c.timeSince ? `<span>${escapeHtml(c.timeSince)}</span>` : ""}
            ${mapUrl ? `<a class="meta-loc" href="${mapUrl}" target="_blank" rel="noopener">📍 ${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}</a>` : c.unknownLocation ? `<span class="dim">${escapeHtml(t("card.unknown_location"))}</span>` : ""}
          </div>
        </div>
        <div class="contact-right">
          <span class="status-dot ${c.online ? "dot-online" : "dot-offline"}"></span>
        </div>
      </div>`;
        }
        _render() {
            var _a, _b, _c;
            if (!this._hass || !this._config)
                return;
            const t = makeLocalize((_c = (_a = this._hass.language) !== null && _a !== void 0 ? _a : (_b = this._hass.locale) === null || _b === void 0 ? void 0 : _b.language) !== null && _c !== void 0 ? _c : "en");
            const contacts = this._discoverContacts(t);
            if (!contacts.length) {
                this._setBody(`<div class="empty">${t("card.empty_contacts")}</div>`);
                return;
            }
            this._setBody(`<div class="section-label">${t("card.section_contacts")}</div>` +
                `<div class="contact-list">${contacts.map((c) => this._renderRow(c, t)).join("")}</div>`);
        }
        _setBody(body) {
            var _a, _b;
            const constrained = !!((_b = (_a = this._config) === null || _a === void 0 ? void 0 : _a.grid_options) === null || _b === void 0 ? void 0 : _b.rows);
            const cls = constrained ? " class=\"grid-rows\"" : "";
            this.shadowRoot.innerHTML = `<style>${STYLES}${CONTACT_STYLES}</style><ha-card${cls}>${body}</ha-card>`;
            if (constrained)
                this._scheduleTrim(".contact-row");
        }
        _scheduleTrim(rowSelector) {
            if (this._trimTimer !== null)
                cancelAnimationFrame(this._trimTimer);
            this.style.opacity = "0";
            this._trimTimer = requestAnimationFrame(() => {
                var _a;
                this._trimTimer = null;
                const card = this.shadowRoot.querySelector("ha-card");
                const h = (_a = card === null || card === void 0 ? void 0 : card.clientHeight) !== null && _a !== void 0 ? _a : 0;
                if (card && h) {
                    for (const el of Array.from(card.querySelectorAll(rowSelector))) {
                        el.style.visibility = el.offsetTop + el.offsetHeight > h ? "hidden" : "";
                    }
                }
                this.style.opacity = "";
            });
        }
        getCardSize() {
            return 4;
        }
        static getConfigElement() {
            return document.createElement("meshcore-contact-card-editor");
        }
        static getStubConfig() {
            return { max_contact_age_days: DEFAULT_MAX_AGE_DAYS };
        }
    }
    class MeshcoreContactCardEditor extends HTMLElement {
        setConfig(config) {
            this._config = { ...config };
            this._renderEditor();
        }
        set hass(hass) {
            this._hass = hass;
            const form = this.querySelector("ha-form");
            if (form)
                form.hass = hass;
        }
        _renderEditor() {
            var _a, _b, _c, _d, _e, _f;
            if (!this._config)
                return;
            while (this.lastChild)
                this.removeChild(this.lastChild);
            const form = document.createElement("ha-form");
            form.hass = this._hass;
            const t = makeLocalize((_e = (_b = (_a = this._hass) === null || _a === void 0 ? void 0 : _a.language) !== null && _b !== void 0 ? _b : (_d = (_c = this._hass) === null || _c === void 0 ? void 0 : _c.locale) === null || _d === void 0 ? void 0 : _d.language) !== null && _e !== void 0 ? _e : "en");
            form.schema = [
                {
                    name: "max_contact_age_days",
                    label: t("editor.max_contact_age"),
                    selector: { number: { min: 1, max: 365, step: 1, unit_of_measurement: "days", mode: "box" } },
                },
            ];
            form.data = {
                max_contact_age_days: (_f = this._config.max_contact_age_days) !== null && _f !== void 0 ? _f : DEFAULT_MAX_AGE_DAYS,
            };
            form.computeLabel = (s) => { var _a; return (_a = ("label" in s ? s.label : undefined)) !== null && _a !== void 0 ? _a : s.name; };
            form.addEventListener("value-changed", (e) => {
                const value = e.detail.value;
                this._config = { ...this._config, max_contact_age_days: Number(value["max_contact_age_days"]) };
                this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config } }));
            });
            this.appendChild(form);
        }
    }

    const CHANNEL_STYLES = `
  .channel-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .channel-row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    border-radius: 18px;
    background: rgba(128, 128, 128, 0.04);
    backdrop-filter: blur(4px);
    border: 1px solid rgba(128, 128, 128, 0.1);
    transition: transform 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
    cursor: pointer;
  }
  .channel-row:hover {
    transform: translateY(-1px);
    background: rgba(128, 128, 128, 0.07);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  }

  .channel-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .channel-dot.active {
    background: var(--mesh-green);
    box-shadow: 0 0 8px rgba(74, 222, 128, 0.6);
    animation: channel-pulse-glow 2s ease-in-out infinite;
  }
  .channel-dot.inactive {
    background: var(--secondary-text-color);
    opacity: 0.4;
  }

  @keyframes channel-pulse-glow {
    0%, 100% { box-shadow: 0 0 4px rgba(74, 222, 128, 0.4); }
    50% { box-shadow: 0 0 12px rgba(74, 222, 128, 0.8); }
  }

  .channel-hub {
    font-weight: 500;
    color: var(--secondary-text-color);
    white-space: nowrap;
    flex-shrink: 0;
    font-size: 12px;
    letter-spacing: -0.01em;
  }

  .channel-name {
    font-weight: 600;
    font-size: 0.95rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--primary-text-color);
  }
`;
    /**
     * Parse hub name and channel name from a channel entity.
     *
     * Entity ID pattern:  binary_sensor.meshcore_<hubprefix>_ch_<index>_messages
     * Friendly name pattern: MeshCore <HubName> (<hubprefix>) <ChannelName> Messages
     *
     * We prefer the friendly_name parser because it carries the human-readable hub
     * name and channel name. Fall back to the entity ID when the name is absent.
     */
    function parseChannel(entityId, attrs) {
        var _a;
        const channelIndex = typeof attrs["channel_index"] === "number" ? attrs["channel_index"] : 0;
        // Hub prefix and index always come from the entity ID
        const idm = entityId.match(/^binary_sensor\.meshcore_([^_]+(?:_[^_]+)*)_ch_(\d+)_messages$/);
        const hubFromId = idm ? idm[1] : entityId;
        const chIdx = idm ? parseInt(idm[2], 10) : channelIndex;
        const friendly = String((_a = attrs["friendly_name"]) !== null && _a !== void 0 ? _a : "");
        // Full format: "MeshCore YubaWifi (55733c) Public Messages"
        const full = friendly.match(/^MeshCore\s+(.+?)\s+\([0-9a-f]+\)\s+(.+?)\s+Messages\b/i);
        if (full) {
            return { hubName: full[1], channelName: full[2], channelIndex: chIdx };
        }
        // Short format: "Public Messages" — strip trailing " Messages"
        const short = friendly.match(/^(.+?)\s+Messages\b/i);
        if (short) {
            return { hubName: hubFromId, channelName: short[1], channelIndex: chIdx };
        }
        return { hubName: hubFromId, channelName: friendly || `Ch ${chIdx}`, channelIndex: chIdx };
    }
    class MeshcoreChannelCard extends HTMLElement {
        constructor() {
            super();
            this._fp = null;
            this._lastRender = 0;
            this._renderTimer = null;
            this._trimTimer = null;
            this.attachShadow({ mode: "open" });
            this.shadowRoot.addEventListener("click", (e) => {
                const el = e.target.closest("[data-entity]");
                if (el === null || el === void 0 ? void 0 : el.dataset["entity"]) {
                    const event = new Event("hass-more-info", { bubbles: true, composed: true });
                    event.detail = {
                        entityId: el.dataset["entity"],
                    };
                    this.dispatchEvent(event);
                }
            });
        }
        setConfig(config) {
            this._config = config;
            this._fp = null;
            this._render();
        }
        set hass(hass) {
            this._hass = hass;
            const fp = Object.entries(hass.states)
                .filter(([id]) => /^binary_sensor\.meshcore_.*_ch_\d+_messages$/.test(id))
                .map(([id, s]) => `${id}=${s.state}`)
                .join("|");
            if (fp === this._fp)
                return;
            this._fp = fp;
            const now = Date.now();
            if (now - this._lastRender >= 10000) {
                this._lastRender = now;
                this._render();
            }
            else if (!this._renderTimer) {
                const delay = 10000 - (now - this._lastRender);
                this._renderTimer = setTimeout(() => {
                    this._renderTimer = null;
                    this._lastRender = Date.now();
                    this._render();
                }, delay);
            }
        }
        _discoverChannels() {
            if (!this._hass)
                return [];
            return Object.entries(this._hass.states)
                .filter(([id]) => /^binary_sensor\.meshcore_.*_ch_\d+_messages$/.test(id))
                .map(([entityId, state]) => {
                const attrs = state.attributes;
                const { hubName, channelName, channelIndex } = parseChannel(entityId, attrs);
                return {
                    entityId,
                    hubName,
                    channelName,
                    channelIndex,
                    active: state.state === "Active",
                };
            })
                .sort((a, b) => {
                const ch = a.channelIndex - b.channelIndex;
                return ch !== 0 ? ch : a.hubName.localeCompare(b.hubName);
            });
        }
        _renderRow(ch) {
            return `
      <div class="channel-row" data-entity="${escapeHtml(ch.entityId)}">
        <span class="channel-dot ${ch.active ? "active" : "inactive"}"></span>
        <span class="channel-hub">${escapeHtml(ch.hubName)}</span>
        <span class="channel-name">${escapeHtml(ch.channelName)}</span>
      </div>`;
        }
        _render() {
            var _a, _b, _c;
            if (!this._hass || !this._config)
                return;
            const t = makeLocalize((_c = (_a = this._hass.language) !== null && _a !== void 0 ? _a : (_b = this._hass.locale) === null || _b === void 0 ? void 0 : _b.language) !== null && _c !== void 0 ? _c : "en");
            const channels = this._discoverChannels();
            if (!channels.length) {
                this._setBody(`<div class="empty">${t("card.empty_channels")}</div>`);
                return;
            }
            this._setBody(`<div class="section-label">${t("card.section_channels")}</div>` +
                `<div class="channel-list">${channels.map((ch) => this._renderRow(ch)).join("")}</div>`);
        }
        _setBody(body) {
            var _a, _b;
            const constrained = !!((_b = (_a = this._config) === null || _a === void 0 ? void 0 : _a.grid_options) === null || _b === void 0 ? void 0 : _b.rows);
            const cls = constrained ? " class=\"grid-rows\"" : "";
            this.shadowRoot.innerHTML = `<style>${STYLES}${CHANNEL_STYLES}</style><ha-card${cls}>${body}</ha-card>`;
            if (constrained)
                this._scheduleTrim(".channel-row");
        }
        _scheduleTrim(rowSelector) {
            if (this._trimTimer !== null)
                cancelAnimationFrame(this._trimTimer);
            this.style.opacity = "0";
            this._trimTimer = requestAnimationFrame(() => {
                var _a;
                this._trimTimer = null;
                const card = this.shadowRoot.querySelector("ha-card");
                const h = (_a = card === null || card === void 0 ? void 0 : card.clientHeight) !== null && _a !== void 0 ? _a : 0;
                if (card && h) {
                    for (const el of Array.from(card.querySelectorAll(rowSelector))) {
                        el.style.visibility = el.offsetTop + el.offsetHeight > h ? "hidden" : "";
                    }
                }
                this.style.opacity = "";
            });
        }
        getCardSize() {
            return 3;
        }
        static getConfigElement() {
            return document.createElement("meshcore-channel-card-editor");
        }
        static getStubConfig() {
            return {};
        }
    }
    class MeshcoreChannelCardEditor extends HTMLElement {
        setConfig(config) {
            this._config = { ...config };
        }
        set hass(_hass) {
            // no entity pickers needed — channel card has no user-configurable entities
        }
        connectedCallback() {
            // Editor has no controls; all discovery is automatic.
            while (this.lastChild)
                this.removeChild(this.lastChild);
            const msg = document.createElement("p");
            msg.style.cssText = "margin: 16px; color: var(--secondary-text-color); font-size: 14px;";
            msg.textContent = "Channels are discovered automatically from the MeshCore integration.";
            this.appendChild(msg);
        }
    }

    // ── Registration ──────────────────────────────────────────────────────────────
    if (!customElements.get("meshcore-card")) {
        customElements.define("meshcore-card", MeshcoreCard);
    }
    if (!customElements.get("meshcore-card-editor")) {
        customElements.define("meshcore-card-editor", MeshcoreCardEditor);
    }
    if (!customElements.get("meshcore-contact-card")) {
        customElements.define("meshcore-contact-card", MeshcoreContactCard);
    }
    if (!customElements.get("meshcore-contact-card-editor")) {
        customElements.define("meshcore-contact-card-editor", MeshcoreContactCardEditor);
    }
    window.customCards = window.customCards || [];
    if (!window.customCards.find((c) => c.type === "meshcore-card")) {
        window.customCards.push({
            type: "meshcore-card",
            name: "MeshCore Card",
            description: "Displays node statistics from the MeshCore integration",
            preview: true,
            documentationURL: "https://github.com/jpettitt/meshcore-card",
        });
    }
    if (!window.customCards.find((c) => c.type === "meshcore-contact-card")) {
        window.customCards.push({
            type: "meshcore-contact-card",
            name: "MeshCore Contact Card",
            description: "Lists all MeshCore contact nodes sorted by most recently heard",
            preview: true,
            documentationURL: "https://github.com/jpettitt/meshcore-card",
        });
    }
    if (!customElements.get("meshcore-channel-card")) {
        customElements.define("meshcore-channel-card", MeshcoreChannelCard);
    }
    if (!customElements.get("meshcore-channel-card-editor")) {
        customElements.define("meshcore-channel-card-editor", MeshcoreChannelCardEditor);
    }
    if (!window.customCards.find((c) => c.type === "meshcore-channel-card")) {
        window.customCards.push({
            type: "meshcore-channel-card",
            name: "MeshCore Channel Card",
            description: "Shows active MeshCore channels by hub",
            preview: true,
            documentationURL: "https://github.com/jpettitt/meshcore-card",
        });
    }

})();
