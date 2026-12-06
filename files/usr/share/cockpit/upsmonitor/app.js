/* AwardTech UPS Monitor - Cockpit client */
(() => {
    "use strict";

    const UPS_MONITOR_VERSION = "v1.0.0";
    const CONFIG_HELPER = "/usr/libexec/upsmonitor-config";
    const $ = (id) => document.getElementById(id);
    let nutConfig = null;
    let pollTimer = null;
    let pollInFlight = false;

    function parseMetrics(raw) {
        const metrics = {};
        raw.split(/\r?\n/).forEach((line) => {
            const separator = line.indexOf(":");
            if (separator < 1) return;
            metrics[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
        });
        return metrics;
    }

    function number(metrics, key) {
        const value = Number.parseFloat(metrics[key]);
        return Number.isFinite(value) ? value : null;
    }

    function setText(id, value) {
        const element = $(id);
        if (element) element.textContent = value;
    }

    function setGauge(id, value, min, max, display, suffix = "") {
        const gauge = $(id);
        if (!gauge) return;

        const arc = gauge.querySelector(".gauge-value");
        const valueNode = gauge.querySelector(".gauge-reading");
        const minNode = gauge.querySelector(".gauge-min");
        const maxNode = gauge.querySelector(".gauge-max");

        if (minNode) minNode.textContent = String(min);
        if (maxNode) maxNode.textContent = String(max);

        if (value === null || value === undefined || !Number.isFinite(value)) {
            if (arc) arc.style.strokeDashoffset = "518";
            if (valueNode) valueNode.textContent = "—";
            gauge.classList.add("is-unavailable");
            return;
        }

        gauge.classList.remove("is-unavailable");
        const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
        if (arc) arc.style.strokeDashoffset = String(518 * (1 - ratio));
        if (valueNode) valueNode.textContent = display + suffix;
    }

    function formatRuntime(seconds) {
        if (seconds === null) return "—";
        const total = Math.max(0, Math.floor(seconds));
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const secs = total % 60;
        return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }

    function updateOutputPanel(status) {
        const panel = $("output-voltage-panel");
        const state = $("output-state");
        const value = $("output-voltage-reading");
        const qualifier = $("output-voltage-qualifier");
        const note = $("output-voltage-note");
        const flags = new Set((status || "").split(/\\s+/));

        if (!panel || !state || !value || !qualifier || !note) return;

        panel.classList.remove("output-on-line", "output-on-battery", "output-unknown");

        if (flags.has("OB")) {
            panel.classList.add("output-on-battery");
            state.textContent = "On battery";
            value.textContent = "230 V";
            qualifier.textContent = "±10%";
            note.textContent = "230 Vac (on battery)";
        } else if (flags.has("OL")) {
            panel.classList.add("output-on-line");
            state.textContent = "On mains power";
            value.textContent = "230 V";
            qualifier.textContent = "AC nominal";
            note.textContent = "230 Vac (on grid)";
        } else {
            panel.classList.add("output-unknown");
            state.textContent = "Status unavailable";
            value.textContent = "230 V";
            qualifier.textContent = "AC nominal";
            note.textContent = "Nominal output specification";
        }
    }

    function setStatus(status) {
        const badge = $("connection-status");
        const indicators = {
            online: $("indicator-online"),
            battery: $("indicator-battery"),
            overload: $("indicator-overload"),
            low: $("indicator-low")
        };

        Object.values(indicators).forEach((node) => node && node.classList.remove("active"));
        if (!badge) return;

        const flags = new Set((status || "").split(/\s+/));
        if (flags.has("OL")) {
            badge.textContent = "On Line";
            badge.className = "status-pill status-online";
            indicators.online?.classList.add("active");
        } else if (flags.has("OB")) {
            badge.textContent = "On Battery";
            badge.className = "status-pill status-battery";
            indicators.battery?.classList.add("active");
        } else {
            badge.textContent = status || "Unknown";
            badge.className = "status-pill status-unknown";
        }
        if (flags.has("OVER")) indicators.overload?.classList.add("active");
        if (flags.has("LB")) indicators.low?.classList.add("active");
    }

    function updateDashboard(metrics, raw) {
        const charge = number(metrics, "battery.charge");
        const load = number(metrics, "ups.load");
        const inputVoltage = number(metrics, "input.voltage");
        // Output voltage is not exposed by this UPS through NUT; show nominal specification only.
        const batteryVoltage = number(metrics, "battery.voltage");
        const runtime = number(metrics, "battery.runtime");
        const nominalPower = number(metrics, "ups.realpower.nominal");
        const estimatedWatts = load !== null && nominalPower !== null
            ? Math.round(load / 100 * nominalPower) : null;

        setGauge("gauge-battery", charge, 0, 100, charge === null ? "—" : charge.toFixed(0), "%");
        setGauge("gauge-load", load, 0, 100, load === null ? "—" : load.toFixed(0), "%");
        setGauge("gauge-input", inputVoltage, 210, 270, inputVoltage === null ? "—" : inputVoltage.toFixed(1), " V");
        updateOutputPanel(metrics["ups.status"] || "");
        setGauge("gauge-battery-voltage", batteryVoltage, 18, 30, batteryVoltage === null ? "—" : batteryVoltage.toFixed(1), " V");
        // This UPS does not report frequency; 50 Hz is the configured Australian mains nominal.
        setGauge("gauge-frequency", 50, 49, 51, "50.0", " Hz");
        setText("frequency-note", "Nominal · 50 Hz supply");

        setText("runtime-reading", formatRuntime(runtime));
        setText("watts-reading", estimatedWatts === null ? "—" : `${estimatedWatts} W`);
        setText("nominal-power", nominalPower === null ? "—" : `${nominalPower} W`);
        setText("device-name", metrics["ups.model"] || metrics["device.model"] || "—");
        setText("device-manufacturer", metrics["ups.mfr"] || metrics["device.mfr"] || "—");
        setText("device-serial", metrics["ups.serial"] || metrics["device.serial"] || "—");
        setText("device-id", metrics["device.type"] || "—");
        setText("firmware-version", metrics["ups.firmware"] || metrics["ups.firmware.version"] || "Unknown");
        setText("battery-type", metrics["battery.type"] || "—");
        setText("battery-nominal", metrics["battery.voltage.nominal"] ? `${metrics["battery.voltage.nominal"]} V` : "—");
        setText("input-nominal", metrics["input.voltage.nominal"] ? `${metrics["input.voltage.nominal"]} V` : "—");
        setText("self-test", metrics["ups.test.result"] || "Not reported");
        setText("beeper-status", metrics["ups.beeper.status"] || "Not reported");
        setText("sensitivity", metrics["input.sensitivity"] || "Not reported");
        setText("nut-driver", metrics["driver.name"] || "—");
        setText("nut-version", metrics["driver.version"] || "—");
        setText("server-name", `${nutConfig.host}:${nutConfig.port}`);
        setText("ups-name", nutConfig.ups);
        setText("connection-ups-name", nutConfig.ups);

        const test = $("self-test");
        if (test) {
            test.className = /passed/i.test(metrics["ups.test.result"] || "") ? "detail-value good" : "detail-value";
        }

        setStatus(metrics["ups.status"] || "");
        const output = $("all-metrics");
        if (output) output.textContent = raw;

        const now = new Date();
        setText("last-updated", now.toLocaleTimeString());
        setText("connection-message", `Connected to NUT server ${nutConfig.host}:${nutConfig.port}`);
        const dot = $("connection-dot");
        if (dot) dot.className = "connection-dot connected";
    }

    function showError(error) {
        const dot = $("connection-dot");
        if (dot) dot.className = "connection-dot disconnected";
        const badge = $("connection-status");
        if (badge) {
            badge.textContent = "Disconnected";
            badge.className = "status-pill status-error";
        }
        const target = nutConfig ? `${nutConfig.ups}@${nutConfig.host}:${nutConfig.port}` : "configured NUT UPS";
        setText("connection-message", `Unable to read ${target}: ${error.message || error}`);
        setText("last-updated", "Connection error");
        if (nutConfig && !nutConfig.reestablish_connection) stopPolling();
    }

    function startPolling() {
        if (!nutConfig || pollTimer !== null) return;
        pollTimer = window.setInterval(fetchStatus, nutConfig.polling_interval * 1000);
    }

    function stopPolling() {
        if (pollTimer !== null) {
            window.clearInterval(pollTimer);
            pollTimer = null;
        }
    }

    function fetchStatus() {
        if (!nutConfig || pollInFlight) return;
        pollInFlight = true;
        const target = `${nutConfig.ups}@${nutConfig.host}:${nutConfig.port}`;
        cockpit.spawn(
            ["/usr/bin/upsc", target],
            { superuser: "require", err: "message" }
        ).then((result) => {
            updateDashboard(parseMetrics(result), result);
            startPolling();
        }).catch(showError).finally(() => {
            pollInFlight = false;
        });
    }

    function showConfigurationError(error) {
        const dot = $("connection-dot");
        if (dot) dot.className = "connection-dot disconnected";
        const badge = $("connection-status");
        if (badge) {
            badge.textContent = "Configuration error";
            badge.className = "status-pill status-error";
        }
        setText("connection-message", `Unable to load /etc/cockpit/upsmonitor.conf: ${error.message || error}`);
        setText("last-updated", "Configuration error");
        setText("polling-label", "Auto-refresh unavailable");
    }

    function loadConfiguration() {
        cockpit.spawn([CONFIG_HELPER], { superuser: "require", err: "message" })
            .then((raw) => {
                nutConfig = JSON.parse(raw);
                setText("server-name", `${nutConfig.host}:${nutConfig.port}`);
                setText("ups-name", nutConfig.ups);
                setText("connection-ups-name", nutConfig.ups);
                setText("polling-label", `Auto-refresh: ${nutConfig.polling_interval} seconds`);
                setText("connection-message", `Connecting to NUT server ${nutConfig.host}:${nutConfig.port}…`);
                fetchStatus();
                startPolling();
            })
            .catch(showConfigurationError);
    }

    document.addEventListener("DOMContentLoaded", () => {
        setText("ups-monitor-version", UPS_MONITOR_VERSION);
        $("refresh-btn")?.addEventListener("click", fetchStatus);
        loadConfiguration();
    });
})();