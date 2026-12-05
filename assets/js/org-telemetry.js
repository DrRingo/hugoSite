(function (root) {
  "use strict";

  var SESSION_KEY = "org_telemetry_sid";
  var currentScript = typeof document !== "undefined" ? document.currentScript : null;

  function resolveRawEndpoint(overrideEndpoint) {
    var raw = overrideEndpoint ? String(overrideEndpoint) : "";
    if (!raw && currentScript && currentScript.dataset) {
      raw = currentScript.dataset.telemetryEndpoint || "";
    }
    if (!raw && typeof document !== "undefined") {
      var tagged = document.querySelector("script[data-telemetry-endpoint]");
      if (tagged) raw = tagged.getAttribute("data-telemetry-endpoint") || "";
    }
    if (!raw && typeof document !== "undefined") {
      var meta = document.querySelector('meta[name="org-telemetry-endpoint"]');
      if (meta) raw = meta.getAttribute("content") || "";
    }
    if (!raw && typeof window !== "undefined" && typeof window.ORG_TELEMETRY_ENDPOINT === "string") {
      raw = window.ORG_TELEMETRY_ENDPOINT;
    }
    return String(raw || "").trim();
  }

  function resolveBaseOrigin(overrideEndpoint) {
    var raw = resolveRawEndpoint(overrideEndpoint);
    if (!raw) return "";
    return raw
      .replace(/\/api\/collections\/[^/]+\/records\/?$/i, "")
      .replace(/\/+$/, "");
  }

  function resolveCollectionEndpoint(collectionName, overrideEndpoint) {
    var base = resolveBaseOrigin(overrideEndpoint);
    if (!base) return "";
    var col = String(collectionName || "interactions").replace(/[^a-zA-Z0-9_-]/g, "");
    return base + "/api/collections/" + col + "/records";
  }

  function resolveEndpoint(overrideEndpoint) {
    return resolveCollectionEndpoint("interactions", overrideEndpoint);
  }

  function getSessionId() {
    try {
      var existing = typeof window !== "undefined" && window.localStorage
        ? window.localStorage.getItem(SESSION_KEY)
        : null;
      if (existing && existing.length >= 8) return existing;
    } catch (_) {}

    var generated = "";
    try {
      if (typeof window !== "undefined" && window.crypto && typeof window.crypto.randomUUID === "function") {
        generated = window.crypto.randomUUID().replace(/-/g, "");
      }
    } catch (_) {}
    if (!generated) {
      generated =
        "s" +
        Date.now().toString(36) +
        Math.random().toString(36).slice(2, 12);
    }

    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(SESSION_KEY, generated);
      }
    } catch (_) {}
    return generated;
  }

  function enrichPayload(payload) {
    var base = payload && typeof payload === "object" ? Object.assign({}, payload) : {};
    var now = new Date();
    if (!base.client_ts) base.client_ts = now.toISOString();
    if (typeof base.tz_offset_min !== "number") base.tz_offset_min = now.getTimezoneOffset();
    if (typeof base.viewport_w !== "number" && typeof window !== "undefined" && window.innerWidth) {
      base.viewport_w = window.innerWidth;
    }
    if (!base.widget_version) base.widget_version = 2;
    return base;
  }

  function normalizeArgs(arg1, arg2, arg3, arg4) {
    if (
      typeof arg3 !== "undefined" ||
      typeof arg4 !== "undefined" ||
      typeof arg2 === "string"
    ) {
      return {
        widget_type: String(arg1 || "").slice(0, 64),
        widget_id: String(arg2 || "").slice(0, 128),
        action: String(arg3 || "interact").slice(0, 64),
        payload: enrichPayload(arg4)
      };
    }
    var evt = String(arg1 || "");
    var parts = evt.split("_");
    var data = arg2 && typeof arg2 === "object" ? arg2 : {};
    return {
      widget_type: (parts[0] || evt || "widget").slice(0, 64),
      widget_id: String(data.id || "").slice(0, 128),
      action: (parts.slice(1).join("_") || "interact").slice(0, 64),
      payload: enrichPayload(data)
    };
  }

  function postJson(url, bodyObj, fetchFn) {
    var impl = fetchFn || (typeof window !== "undefined" && window.fetch && window.fetch.bind(window));
    if (!url || typeof impl !== "function") return Promise.resolve({ ok: false, status: 0 });
    return impl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyObj),
      keepalive: true
    })
      .then(function (res) {
        return { ok: !!(res && res.ok), status: res ? res.status : 0 };
      })
      .catch(function () {
        return { ok: false, status: 0 };
      });
  }

  function trackInteraction(arg1, arg2, arg3, arg4) {
    try {
      var endpoint = resolveCollectionEndpoint("interactions");
      if (!endpoint) return Promise.resolve(false);
      var norm = normalizeArgs(arg1, arg2, arg3, arg4);
      var pageSlug = (typeof window !== "undefined" && window.location && window.location.pathname
        ? window.location.pathname
        : "/").slice(0, 256);

      return postJson(endpoint, {
        session_id: getSessionId(),
        page_slug: pageSlug,
        widget_type: norm.widget_type,
        widget_id: norm.widget_id,
        action: norm.action,
        archived: false,
        payload: norm.payload
      }).then(function (res) {
        return res.ok;
      });
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function submitFormRecord(record, overrideEndpoint) {
    try {
      var rec = record && typeof record === "object" ? record : {};
      var formEndpoint = resolveCollectionEndpoint("form_submissions", overrideEndpoint);
      if (!formEndpoint) return Promise.resolve(false);

      var sid = getSessionId();
      var pageSlug = String(
        rec.page_slug ||
          (typeof window !== "undefined" && window.location && window.location.pathname
            ? window.location.pathname
            : "/")
      ).slice(0, 256);
      var enriched = enrichPayload(rec.payload || {});
      var bodyObj = {
        session_id: sid,
        site: String(rec.site || "").slice(0, 64),
        page_slug: pageSlug,
        form_id: String(rec.form_id || "unknown").slice(0, 128),
        run_mode: String(rec.run_mode || "local").slice(0, 32),
        view_mode: String(rec.view_mode || "all").slice(0, 32),
        total_duration_ms: Number(rec.total_duration_ms || 0),
        archived: false,
        payload: enriched
      };

      return postJson(formEndpoint, bodyObj).then(function (res) {
        if (res.ok) return true;
        // Fallback nếu server PocketBase chưa import bảng form_submissions
        if (res.status === 404) {
          var fallbackUrl = resolveCollectionEndpoint("interactions", overrideEndpoint);
          return postJson(fallbackUrl, {
            session_id: sid,
            page_slug: pageSlug,
            widget_type: "form",
            widget_id: bodyObj.form_id,
            action: "submit",
            archived: false,
            payload: Object.assign(
              {
                run_mode: bodyObj.run_mode,
                view_mode: bodyObj.view_mode,
                total_duration_ms: bodyObj.total_duration_ms
              },
              enriched
            )
          }).then(function (r2) {
            return r2.ok;
          });
        }
        return false;
      });
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  var api = {
    resolveBaseOrigin: resolveBaseOrigin,
    resolveCollectionEndpoint: resolveCollectionEndpoint,
    resolveEndpoint: resolveEndpoint,
    getSessionId: getSessionId,
    enrichPayload: enrichPayload,
    normalizeArgs: normalizeArgs,
    trackInteraction: trackInteraction,
    submitFormRecord: submitFormRecord
  };

  if (typeof window !== "undefined") {
    window.trackInteraction = trackInteraction;
    window.submitFormRecord = submitFormRecord;
    window.OrgTelemetry = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.OrgTelemetry = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
