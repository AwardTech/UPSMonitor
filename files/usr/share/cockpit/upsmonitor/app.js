/* AwardTech UPS Monitor - Cockpit client */
(() => {
    "use strict";

    const UPS_MONITOR_VERSION = "v1.1.0";
    const CONFIG_HELPER = "/usr/libexec/upsmonitor-config";
    const $ = (id) => document.getElementById(id);
    let nutConfig = null;
    let pollTimer = null;
    let pollInFlight = false;

    function parseMetrics(raw) {
        const metrics = {};
        raw.split(/\r?\n/).forEach((line) => {
            const separator = line.indexOf(":");
            if (separator > 0) metrics[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
        });
        return metrics;
    }

    function number(metrics, key) {
        if (metrics[key] === undefined || metrics[key] === "") return null;
        const value = Number.parseFloat(metrics[key]);
        return Number.isFinite(value) ? value : null;
    }

    function setText(id, value) {
        const element = $(id);
        if (element) element.textContent = value;
    }

    function formatNumber(value, decimals = 1) {
        return Number.isInteger(value) ? String(value) : value.toFixed(decimals);
    }

    function setGauge(id, value, min, max, suffix = "", qualifier = "") {
        const gauge = $(id);
        if (!gauge) return;
        const arc = gauge.querySelector(".gauge-value");
        const reading = gauge.querySelector(".gauge-reading");
        const minNode = gauge.querySelector(".gauge-min");
        const maxNode = gauge.querySelector(".gauge-max");
        const qualifierNode = $(id + "-qualifier");

        if (minNode) minNode.textContent = String(min);
        if (maxNode) maxNode.textContent = String(max);

        if (value === null) {
            if (arc) arc.style.strokeDashoffset = "518";
            if (reading) reading.textContent = "Not reported";
            gauge.classList.add("is-unavailable");
            if (qualifierNode) qualifierNode.textContent = "Not reported";
            return;
        }

        gauge.classList.remove("is-unavailable");
        const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
        if (arc) arc.style.strokeDashoffset = String(518 * (1 - ratio));
        if (reading) reading.textContent = `${formatNumber(value)}${suffix}`;
        if (qualifierNode) qualifierNode.textContent = qualifier;
    }

    function setMetricGauge(id, metrics, actualKey, nominalKey, min, max, suffix = "", decimals = 1) {
        const actual = number(metrics, actualKey);
        if (actual !== null) {
            setGauge(id, actual, min, max, suffix, "Actual");
            return;
        }
        const nominal = number(metrics, nominalKey);
        if (nominal !== null) {
            setGauge(id, nominal, min, max, suffix, "Nominal");
            return;
        }
        setGauge(id, null, min, max, suffix, "Not reported");
    }

    function setBatteryVoltageGauge(metrics) {
        const actual = number(metrics, "battery.voltage");
        const nominal = number(metrics, "battery.voltage.nominal");
        const reference = nominal !== null ? nominal : actual;
        const min = reference !== null && reference > 0 ? reference * 0.75 : 0;
        const max = reference !== null && reference > 0 ? reference * 1.25 : 60;
        if (actual !== null) {
            setGauge("gauge-battery-voltage", actual, min, max, " V", "Actual");
        } else if (nominal !== null) {
            setGauge("gauge-battery-voltage", nominal, min, max, " V", "Nominal");
        } else {
            setGauge("gauge-battery-voltage", null, min, max, " V", "Not reported");
        }
    }

    function formatRuntime(seconds) {
        if (seconds === null) return "Not reported";
        const total = Math.max(0, Math.floor(seconds));
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const secs = total % 60;
        return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }

    function setStatus(status) {
        const badge = $("connection-status");
        if (!badge) return;
        const flags = new Set((status || "").trim().split(/\s+/).filter(Boolean));
        badge.className = "status-pill";

        if (flags.has("OVER") || flags.has("LB")) {
            const labels = [];
            if (flags.has("OVER")) labels.push("Overload");
            if (flags.has("LB")) labels.push("Battery Low");
            badge.textContent = labels.join(" · ");
            badge.classList.add("status-critical");
        } else if (flags.has("OB")) {
            badge.textContent = "On Battery";
            badge.classList.add("status-battery");
        } else if (flags.has("OL")) {
            badge.textContent = "On Line";
            badge.classList.add("status-online");
        } else {
            badge.textContent = "Status unknown";
            badge.classList.add("status-unknown");
        }
    }

    function setDetail(id, value, qualifier = "") {
        const node = $(id);
        if (!node) return;
        node.textContent = value === null || value === undefined || value === "" ? "Not reported" : value;
        const label = $(id + "-qualifier");
        if (label) label.textContent = qualifier;
    }

    function detailMetric(metrics, actualKey, nominalKey, suffix = "", decimals = 1) {
        const actual = number(metrics, actualKey);
        if (actual !== null) return { value: `${formatNumber(actual, decimals)}${suffix}`, qualifier: "Actual" };
        const nominal = number(metrics, nominalKey);
        if (nominal !== null) return { value: `${formatNumber(nominal, decimals)}${suffix}`, qualifier: "Nominal" };
        return { value: "Not reported", qualifier: "" };
    }

    function updateDashboard(metrics, raw) {
        const charge = number(metrics, "battery.charge");
        const load = number(metrics, "ups.load");
        const runtime = number(metrics, "battery.runtime");
        const nominalPower = number(metrics, "ups.realpower.nominal");
        const actualWatts = number(metrics, "ups.realpower");
        const estimatedWatts = load !== null && nominalPower !== null
            ? Math.round(load / 100 * nominalPower) : null;

        setGauge("gauge-battery", charge, 0, 100, "%", charge === null ? "Not reported" : "Actual");
        setGauge("gauge-load", load, 0, 100, "%", load === null ? "Not reported" : "Actual");
        setMetricGauge("gauge-input-voltage", metrics, "input.voltage", "input.voltage.nominal", 180, 280, " V");
        setMetricGauge("gauge-input-frequency", metrics, "input.frequency", "input.frequency.nominal", 45, 55, " Hz");
        setBatteryVoltageGauge(metrics);
        setMetricGauge("gauge-output-voltage", metrics, "output.voltage", "output.voltage.nominal", 180, 280, " V");
        setMetricGauge("gauge-output-frequency", metrics, "output.frequency", "output.frequency.nominal", 45, 55, " Hz");

        setText("runtime-reading", formatRuntime(runtime));
        if (actualWatts !== null) {
            setText("watts-reading", `${formatNumber(actualWatts, 0)} W`);
            setText("watts-qualifier", "Actual output power");
        } else if (estimatedWatts !== null) {
            setText("watts-reading", `${estimatedWatts} W`);
            setText("watts-qualifier", "Estimated output power");
        } else {
            setText("watts-reading", "Not reported");
            setText("watts-qualifier", "");
        }

        setDetail("nominal-power", nominalPower === null ? null : `${formatNumber(nominalPower, 0)} W`, nominalPower === null ? "" : "Nominal");
        const detailMap = [
            ["apparent-power", "ups.power", "ups.power.nominal", " VA"],
            ["output-current", "output.current", null, " A"],
            ["battery-current", "battery.current", null, " A"],
            ["battery-temperature", "battery.temperature", null, " °C"],
            ["ups-temperature", "ups.temperature", null, " °C"],
            ["ups-efficiency", "ups.efficiency", null, "%"]
        ];
        detailMap.forEach(([id, actual, nominal, suffix]) => {
            const item = detailMetric(metrics, actual, nominal, suffix);
            setDetail(id, item.value, item.qualifier);
        });

        setDetail("battery-type", metrics["battery.type"] || null);
        setDetail("battery-health", metrics["battery.status"] || null);
        setDetail("charger-status", metrics["battery.charger.status"] || null);
        setDetail("battery-nominal", number(metrics, "battery.voltage.nominal") === null ? null : `${metrics["battery.voltage.nominal"]} V`, "Nominal");
        setDetail("input-nominal", number(metrics, "input.voltage.nominal") === null ? null : `${metrics["input.voltage.nominal"]} V`, "Nominal");
        setDetail("output-nominal", number(metrics, "output.voltage.nominal") === null ? null : `${metrics["output.voltage.nominal"]} V`, "Nominal");
        setDetail("input-frequency-nominal", number(metrics, "input.frequency.nominal") === null ? null : `${metrics["input.frequency.nominal"]} Hz`, "Nominal");
        setDetail("output-frequency-nominal", number(metrics, "output.frequency.nominal") === null ? null : `${metrics["output.frequency.nominal"]} Hz`, "Nominal");
        setDetail("self-test", metrics["ups.test.result"] || null);
        setDetail("beeper-status", metrics["ups.beeper.status"] || null);
        setDetail("sensitivity", metrics["input.sensitivity"] || null);
        setDetail("ups-mode", metrics["ups.mode"] || null);
        setDetail("nut-driver", metrics["driver.name"] || null);
        setDetail("nut-version", metrics["driver.version"] || null);

        setText("ups-name", nutConfig.ups);
        const model = metrics["ups.model"] || metrics["device.model"] || null;
        const manufacturer = metrics["ups.mfr"] || metrics["device.mfr"] || null;
        const serial = metrics["ups.serial"] || metrics["device.serial"] || null;
        const firmware = metrics["ups.firmware"] || metrics["ups.firmware.version"] || null;
        setText("device-name", model || "Not reported");
        setText("device-manufacturer", manufacturer || "Not reported");
        setText("device-serial", serial || "Not reported");
        setText("firmware-version", firmware || "Not reported");
        setDetail("detail-manufacturer", manufacturer);
        setDetail("detail-model", model);
        setDetail("detail-serial", serial);
        setDetail("detail-firmware", firmware);

        const test = $("self-test");
        if (test) test.className = /passed/i.test(metrics["ups.test.result"] || "") ? "detail-value good" : "detail-value";

        setStatus(metrics["ups.status"] || "");
        const output = $("all-metrics");
        if (output) output.textContent = raw;

        setText("server-name", `${nutConfig.host}:${nutConfig.port}`);
        setText("connection-ups-name", nutConfig.ups);
        setText("last-updated", new Date().toLocaleTimeString());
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
        cockpit.spawn(["/usr/bin/upsc", target], { superuser: "require", err: "message" })
            .then((result) => {
                updateDashboard(parseMetrics(result), result);
                startPolling();
            })
            .catch(showError)
            .finally(() => { pollInFlight = false; });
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
                setText("connection-ups-name", nutConfig.ups);
                setText("polling-label", `Auto-refresh: ${nutConfig.polling_interval} seconds`);
                setText("connection-message", `Connecting to NUT server ${nutConfig.host}:${nutConfig.port}…`);
                fetchStatus();
                startPolling();
            })
            .catch(showConfigurationError);
    }

    function loadDashboardHost() {
        cockpit.spawn(["/usr/bin/hostname", "-f"], { err: "message" })
            .then((name) => setText("dashboard-host", name.trim() || "Unknown"))
            .catch(() => setText("dashboard-host", "Unknown"));
    }

    document.addEventListener("DOMContentLoaded", () => {
        setText("ups-monitor-version", UPS_MONITOR_VERSION);
        $("refresh-btn")?.addEventListener("click", fetchStatus);
        loadDashboardHost();
        loadConfiguration();
    });
})();
