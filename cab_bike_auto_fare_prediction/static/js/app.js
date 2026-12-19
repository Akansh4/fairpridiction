/* ==========================================================================
   SmartRide – Frontend Application Logic
   Connects directly to the Flask ML backend (/health, /meta, /predict,
   /predict/batch, /predict/delhi-rate-card).
   ========================================================================== */

(() => {
  "use strict";

  // Human-readable display labels for exact model category values
  const SOURCE_LABELS = {
    bengaluru_ola: "Bengaluru (Ola)",
    bookings: "Bookings Dataset",
    indore_ola: "Indore (Ola)",
    ncr_events: "NCR Events (Delhi-NCR)",
    rides_data: "Rides Data",
  };

  const WEATHER_LABELS = {
    raining: "Raining",
    sunny: "Sunny / Clear",
    not_applicable: "Not Applicable",
    unknown: "Unknown",
  };

  const DELHI_VEHICLE_LABELS = {
    auto_rickshaw: "Auto Rickshaw",
    taxi_non_ac: "Non-AC Taxi",
    taxi_ac: "AC Taxi",
  };

  const HISTORY_KEY = "smartride_prediction_history_v1";
  const MAX_HISTORY = 8;

  const state = {
    meta: null,
    dayMode: "weekday",
    history: [],
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function formatINR(value, decimals = 2) {
    const num = Number(value);
    if (!Number.isFinite(num)) return "₹—";
    return (
      "₹" +
      num.toLocaleString("en-IN", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    );
  }

  function formatTime(date = new Date()) {
    return date.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }

  function prettySource(key) {
    return SOURCE_LABELS[key] || key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function prettyWeather(key) {
    return WEATHER_LABELS[key] || key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function prettyDelhiVehicle(key) {
    return DELHI_VEHICLE_LABELS[key] || key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function apiFetch(url, options = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      const msg = (data && data.error) || `Server returned HTTP ${res.status}. Please try again.`;
      throw new Error(msg);
    }
    return data;
  }

  function setButtonLoading(btn, spinner, textEl, isLoading, loadingLabel, defaultLabel) {
    btn.disabled = isLoading;
    spinner.classList.toggle("hidden", !isLoading);
    textEl.textContent = isLoading ? loadingLabel : defaultLabel;
  }

  function clearFieldError(inputEl, errorEl) {
    if (inputEl) inputEl.classList.remove("invalid");
    if (errorEl) errorEl.textContent = "";
  }

  function setFieldError(inputEl, errorEl, message) {
    if (inputEl) inputEl.classList.add("invalid");
    if (errorEl) errorEl.textContent = message;
  }

  function showAlert(el, message) {
    el.textContent = message;
    el.classList.remove("hidden");
  }

  function hideAlert(el) {
    el.textContent = "";
    el.classList.add("hidden");
  }

  function scrollToResults() {
    const target = $("results");
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  // --------------------------------------------------------------------------
  // Navigation & Scroll Spy
  // --------------------------------------------------------------------------
  function initNavigation() {
    const navbar = $("navbar");
    const toggle = $("navToggle");
    const navLinks = $("navLinks");
    const links = Array.from(document.querySelectorAll(".nav-link"));
    const sections = links
      .map((l) => document.querySelector(l.getAttribute("href")))
      .filter(Boolean);

    toggle.addEventListener("click", () => {
      const open = navLinks.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });

    links.forEach((link) => {
      link.addEventListener("click", () => {
        navLinks.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });

    window.addEventListener(
      "scroll",
      () => {
        navbar.classList.toggle("scrolled", window.scrollY > 16);
        const pos = window.scrollY + 130;
        let currentId = sections[0]?.id || "home";
        for (const sec of sections) {
          if (sec.offsetTop <= pos) {
            currentId = sec.id;
          }
        }
        links.forEach((l) => {
          l.classList.toggle("active", l.getAttribute("href") === `#${currentId}`);
        });
      },
      { passive: true }
    );
  }

  // --------------------------------------------------------------------------
  // Mode Tabs (ML Estimator vs Delhi Rate Card)
  // --------------------------------------------------------------------------
  function initTabs() {
    const tabMl = $("tabMl");
    const tabDelhi = $("tabDelhi");
    const panelMl = $("mlFormPanel");
    const panelDelhi = $("delhiFormPanel");

    function activate(mode) {
      const isMl = mode === "ml";
      tabMl.classList.toggle("active", isMl);
      tabMl.setAttribute("aria-selected", String(isMl));
      tabDelhi.classList.toggle("active", !isMl);
      tabDelhi.setAttribute("aria-selected", String(!isMl));
      panelMl.classList.toggle("hidden", !isMl);
      panelDelhi.classList.toggle("hidden", isMl);
    }

    tabMl.addEventListener("click", () => activate("ml"));
    tabDelhi.addEventListener("click", () => activate("delhi"));
  }

  // --------------------------------------------------------------------------
  // Load backend health & model metadata
  // --------------------------------------------------------------------------
  async function loadBackendInfo() {
    const dot = $("apiStatusDot");
    const statusText = $("apiStatusText");
    const footerVer = $("footerVersion");

    try {
      const [health, meta] = await Promise.all([apiFetch("/health"), apiFetch("/meta")]);
      state.meta = meta;

      dot.classList.add("online");
      dot.classList.remove("offline");
      statusText.textContent = "ML Engine Online • Ready to Predict";
      footerVer.textContent = `scikit-learn ${health.sklearn_version} (trained with ${health.trained_with})`;

      populateSelectOptions(meta);
      populateMetrics(meta);
    } catch (err) {
      dot.classList.add("offline");
      dot.classList.remove("online");
      statusText.textContent = "Unable to connect to backend";
      footerVer.textContent = "Backend connection error";
      showAlert(
        $("mlFormError"),
        "Could not load model metadata from /meta. Please ensure the Flask server is running and refresh the page."
      );
      console.error("Failed to load backend info:", err);
    }
  }

  function populateSelectOptions(meta) {
    const sourceSel = $("sourceDataset");
    const weatherSel = $("weather");
    const weekdaySel = $("weekday");

    sourceSel.innerHTML = "";
    const defaultSource = meta.source_values.includes("bookings")
      ? "bookings"
      : meta.source_values[0];
    meta.source_values.forEach((val) => {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = prettySource(val);
      if (val === defaultSource) opt.selected = true;
      sourceSel.appendChild(opt);
    });

    weatherSel.innerHTML = "";
    const defaultWeather = meta.weather_values.includes("raining")
      ? "raining"
      : meta.weather_values[0];
    meta.weather_values.forEach((val) => {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = prettyWeather(val);
      if (val === defaultWeather) opt.selected = true;
      weatherSel.appendChild(opt);
    });

    if (Array.isArray(meta.weekday_values) && meta.weekday_values.length) {
      weekdaySel.innerHTML = "";
      meta.weekday_values.forEach((day) => {
        const opt = document.createElement("option");
        opt.value = day;
        const isWeekend = day === "Saturday" || day === "Sunday";
        opt.textContent = isWeekend ? `${day} (Weekend)` : day;
        if (day === "Saturday") opt.selected = true;
        weekdaySel.appendChild(opt);
      });
    }

    if (Array.isArray(meta.notes) && meta.notes.length) {
      $("modelNoteText").innerHTML = meta.notes.map((n) => escapeHtml(n)).join(" ");
    }
  }

  function populateMetrics(meta) {
    const m = meta.holdout_metrics || {};
    if (typeof m.test_r2 === "number") {
      $("metricR2").textContent = m.test_r2.toFixed(4);
    }
    if (typeof m.test_mae === "number") {
      $("metricMae").textContent = formatINR(m.test_mae, 1);
    }
    if (typeof m.interval_80pct_coverage === "number") {
      const pct = (m.interval_80pct_coverage * 100).toFixed(1) + "%";
      $("metricCoverage").textContent = pct;
      $("heroCoverage").textContent = pct;
    }
    if (typeof m.interval_80pct_mean_width === "number") {
      $("metricWidth").textContent = `Mean width ${formatINR(m.interval_80pct_mean_width, 0)}`;
    }
    if (typeof m.high_fare_roc_auc === "number") {
      $("metricAuc").textContent = m.high_fare_roc_auc.toFixed(3);
    }
    if (typeof meta.high_fare_threshold === "number") {
      $("highFareThresholdText").textContent =
        `Top 20% high-fare threshold in training data: above ${formatINR(meta.high_fare_threshold, 1)}.`;
    }
  }

  // --------------------------------------------------------------------------
  // Form Controls & Validation
  // --------------------------------------------------------------------------
  function initFormControls() {
    const distInput = $("distanceKm");
    const distSlider = $("distanceSlider");
    const distUnknown = $("distanceUnknown");
    const distControl = $("distanceControl");

    distSlider.addEventListener("input", () => {
      distInput.value = distSlider.value;
      clearFieldError(distInput, $("errDistance"));
    });

    distInput.addEventListener("input", () => {
      const val = parseFloat(distInput.value);
      if (Number.isFinite(val)) {
        distSlider.value = String(Math.min(100, Math.max(0.5, val)));
      }
      clearFieldError(distInput, $("errDistance"));
    });

    distUnknown.addEventListener("change", () => {
      const unknown = distUnknown.checked;
      distControl.classList.toggle("disabled", unknown);
      distInput.disabled = unknown;
      distSlider.disabled = unknown;
      clearFieldError(distInput, $("errDistance"));
    });

    // Delhi slider sync
    const delhiDist = $("delhiDistance");
    const delhiSlider = $("delhiDistanceSlider");

    delhiSlider.addEventListener("input", () => {
      delhiDist.value = delhiSlider.value;
      clearFieldError(delhiDist, $("errDelhiDistance"));
    });

    delhiDist.addEventListener("input", () => {
      const val = parseFloat(delhiDist.value);
      if (Number.isFinite(val)) {
        delhiSlider.value = String(Math.min(60, Math.max(0.5, val)));
      }
      clearFieldError(delhiDist, $("errDelhiDistance"));
    });

    // Day mode toggle (Weekday / Date)
    const modeWeekdayBtn = $("modeWeekdayBtn");
    const modeDateBtn = $("modeDateBtn");
    const weekdayWrap = $("weekdayInputWrap");
    const dateWrap = $("dateInputWrap");
    const rideDate = $("rideDate");

    // Default date input to today
    const todayIso = new Date().toISOString().slice(0, 10);
    rideDate.value = todayIso;

    function setDayMode(mode) {
      state.dayMode = mode;
      const isWeekday = mode === "weekday";
      modeWeekdayBtn.classList.toggle("active", isWeekday);
      modeDateBtn.classList.toggle("active", !isWeekday);
      weekdayWrap.classList.toggle("hidden", !isWeekday);
      dateWrap.classList.toggle("hidden", isWeekday);
      clearFieldError($("weekday"), $("errDay"));
      clearFieldError(rideDate, $("errDay"));
    }

    modeWeekdayBtn.addEventListener("click", () => setDayMode("weekday"));
    modeDateBtn.addEventListener("click", () => setDayMode("date"));

    $("sourceDataset").addEventListener("change", () =>
      clearFieldError($("sourceDataset"), $("errSource"))
    );
    $("weather").addEventListener("change", () =>
      clearFieldError($("weather"), $("errWeather"))
    );

    // Reset buttons
    $("mlResetBtn").addEventListener("click", () => {
      hideAlert($("mlFormError"));
      clearFieldError($("sourceDataset"), $("errSource"));
      clearFieldError($("weather"), $("errWeather"));
      clearFieldError(distInput, $("errDistance"));
      clearFieldError(rideDate, $("errDay"));
      distUnknown.checked = false;
      distControl.classList.remove("disabled");
      distInput.disabled = false;
      distSlider.disabled = false;
      distInput.value = "15";
      distSlider.value = "15";
      setDayMode("weekday");
      if (state.meta) populateSelectOptions(state.meta);
    });

    $("delhiResetBtn").addEventListener("click", () => {
      hideAlert($("delhiFormError"));
      clearFieldError(delhiDist, $("errDelhiDistance"));
      delhiDist.value = "10";
      delhiSlider.value = "10";
      const autoRadio = document.querySelector('input[name="delhi_vehicle"][value="auto_rickshaw"]');
      if (autoRadio) autoRadio.checked = true;
    });
  }

  function buildAndValidateMlPayload() {
    hideAlert($("mlFormError"));

    const sourceEl = $("sourceDataset");
    const weatherEl = $("weather");
    const distEl = $("distanceKm");
    const distUnknown = $("distanceUnknown").checked;
    const weekdayEl = $("weekday");
    const dateEl = $("rideDate");

    clearFieldError(sourceEl, $("errSource"));
    clearFieldError(weatherEl, $("errWeather"));
    clearFieldError(distEl, $("errDistance"));
    clearFieldError(weekdayEl, $("errDay"));
    clearFieldError(dateEl, $("errDay"));

    let valid = true;

    const source = sourceEl.value;
    if (!source) {
      setFieldError(sourceEl, $("errSource"), "Please select a city / ride dataset.");
      valid = false;
    }

    const weather = weatherEl.value;
    if (!weather) {
      setFieldError(weatherEl, $("errWeather"), "Please select a weather condition.");
      valid = false;
    }

    let distanceKm = null;
    if (!distUnknown) {
      const raw = distEl.value.trim();
      const num = Number(raw);
      if (raw === "" || !Number.isFinite(num)) {
        setFieldError(distEl, $("errDistance"), "Enter a valid number or check 'Distance unknown'.");
        valid = false;
      } else if (num <= 0 || num > 200) {
        setFieldError(distEl, $("errDistance"), "Distance must be greater than 0 and at most 200 km.");
        valid = false;
      } else {
        distanceKm = num;
      }
    }

    const payload = {
      source_dataset: source,
      weather,
      distance_km: distanceKm,
    };

    if (state.dayMode === "weekday") {
      if (!weekdayEl.value) {
        setFieldError(weekdayEl, $("errDay"), "Please select a weekday.");
        valid = false;
      } else {
        payload.weekday = weekdayEl.value;
      }
    } else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateEl.value)) {
        setFieldError(dateEl, $("errDay"), "Please choose a valid travel date.");
        valid = false;
      } else {
        payload.date = dateEl.value;
      }
    }

    return valid ? payload : null;
  }

  // --------------------------------------------------------------------------
  // ML Prediction Handlers
  // --------------------------------------------------------------------------
  async function handleMlSubmit(e) {
    e.preventDefault();
    const payload = buildAndValidateMlPayload();
    if (!payload) return;

    const btn = $("mlSubmitBtn");
    const spinner = $("mlSpinner");
    const textEl = $("mlSubmitText");

    setButtonLoading(btn, spinner, textEl, true, "Predicting…", "Predict Fare");
    try {
      const result = await apiFetch("/predict", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      $("cityComparisonCard").classList.add("hidden");
      renderMlResult(result);
      addHistoryEntry({
        mode: "ML Model",
        inputs: `${prettySource(result.input.source_dataset)} • ${prettyWeather(result.input.weather)} • ${
          result.input.distance_km == null ? "Unknown km" : `${result.input.distance_km} km`
        } • ${result.input.weekday}`,
        fare: formatINR(result.predicted_fare),
        extra: `${formatINR(result.fare_range_80pct.low, 0)} – ${formatINR(result.fare_range_80pct.high, 0)}`,
        time: formatTime(),
      });
      scrollToResults();
    } catch (err) {
      showAlert($("mlFormError"), err.message);
    } finally {
      setButtonLoading(btn, spinner, textEl, false, "Predicting…", "Predict Fare");
    }
  }

  async function handleCompareCities() {
    const payload = buildAndValidateMlPayload();
    if (!payload || !state.meta) return;

    const btn = $("compareCitiesBtn");
    const spinner = $("compareSpinner");
    const textEl = $("compareBtnText");

    setButtonLoading(btn, spinner, textEl, true, "Comparing…", "Compare All 5 Cities");
    try {
      const rides = state.meta.source_values.map((source) => ({
        ...payload,
        source_dataset: source,
      }));
      const batch = await apiFetch("/predict/batch", {
        method: "POST",
        body: JSON.stringify({ rides }),
      });

      const selected = batch.predictions.find(
        (p) => p.input.source_dataset === payload.source_dataset
      ) || batch.predictions[0];

      renderMlResult(selected);
      renderCityComparison(batch.predictions, payload.source_dataset, payload);
      addHistoryEntry({
        mode: "ML Batch (5 Cities)",
        inputs: `${prettyWeather(payload.weather)} • ${
          payload.distance_km == null ? "Unknown km" : `${payload.distance_km} km`
        } • ${payload.weekday || payload.date}`,
        fare: formatINR(selected.predicted_fare),
        extra: `Selected: ${prettySource(selected.input.source_dataset)}`,
        time: formatTime(),
      });
      scrollToResults();
    } catch (err) {
      showAlert($("mlFormError"), err.message);
    } finally {
      setButtonLoading(btn, spinner, textEl, false, "Comparing…", "Compare All 5 Cities");
    }
  }

  function renderMlResult(res) {
    $("resultsEmpty").classList.add("hidden");
    $("delhiResultPanel").classList.add("hidden");
    $("mlResultPanel").classList.remove("hidden");

    const { input, predicted_fare, fare_range_80pct, high_fare_probability } = res;
    const low = fare_range_80pct.low;
    const high = fare_range_80pct.high;
    const width = Math.max(0, high - low);

    $("mlResultTime").textContent = `Updated ${formatTime()}`;
    $("mlPredictedFare").textContent = formatINR(predicted_fare, 2);

    const pills = [
      prettySource(input.source_dataset),
      prettyWeather(input.weather),
      input.distance_km == null ? "Distance: Unknown" : `${input.distance_km} km`,
      `${input.weekday}${input.weekday === "Saturday" || input.weekday === "Sunday" ? " (Weekend)" : ""}`,
    ];
    $("mlInputPills").innerHTML = pills.map((p) => `<span class="pill">${escapeHtml(p)}</span>`).join("");

    // Range bar
    $("mlRangeWidth").textContent = `Spread: ${formatINR(width, 0)}`;
    $("mlRangeLow").textContent = formatINR(low, 0);
    $("mlRangeMid").textContent = formatINR(predicted_fare, 0);
    $("mlRangeHigh").textContent = formatINR(high, 0);

    const pctPos = width > 0 ? Math.min(100, Math.max(0, ((predicted_fare - low) / width) * 100)) : 50;
    $("mlRangeMarker").style.left = `${pctPos}%`;

    // High-fare probability
    const probPct = Math.round(high_fare_probability * 1000) / 10;
    $("highFareProb").textContent = `${probPct.toFixed(1)}%`;
    const barFill = $("probBarFill");
    barFill.style.width = `${Math.min(100, Math.max(0, probPct))}%`;

    const riskTag = $("riskTag");
    riskTag.classList.remove("risk-low", "risk-moderate", "risk-high");
    if (probPct >= 50) {
      riskTag.textContent = "High Risk";
      riskTag.classList.add("risk-high");
      barFill.style.background = "#dc2626";
    } else if (probPct >= 25) {
      riskTag.textContent = "Moderate Risk";
      riskTag.classList.add("risk-moderate");
      barFill.style.background = "#d97706";
    } else {
      riskTag.textContent = "Low Risk";
      riskTag.classList.add("risk-low");
      barFill.style.background = "#16a34a";
    }

    // Effective per km rate
    if (input.distance_km != null && input.distance_km > 0) {
      $("effectiveRate").textContent = `${formatINR(predicted_fare / input.distance_km, 2)} / km`;
    } else {
      $("effectiveRate").textContent = "N/A (distance unknown)";
    }
  }

  function renderCityComparison(predictions, selectedSource, payload) {
    const card = $("cityComparisonCard");
    const chart = $("cityBarChart");
    const body = $("cityComparisonBody");

    const sorted = [...predictions].sort((a, b) => b.predicted_fare - a.predicted_fare);
    const maxFare = Math.max(...sorted.map((p) => p.predicted_fare), 1);

    $("cityComparisonSubtitle").textContent =
      `Batch predictions from POST /predict/batch for ${prettyWeather(payload.weather)}, ${
        payload.distance_km == null ? "unknown distance" : `${payload.distance_km} km`
      }, ${sorted[0]?.input.weekday || ""}.`;

    chart.innerHTML = sorted
      .map((p) => {
        const isSel = p.input.source_dataset === selectedSource;
        const pct = Math.max(4, (p.predicted_fare / maxFare) * 100);
        return `
          <div class="bar-row ${isSel ? "highlight" : ""}">
            <div class="bar-label">${escapeHtml(prettySource(p.input.source_dataset))}</div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${pct.toFixed(1)}%"></div>
            </div>
            <div class="bar-value">${formatINR(p.predicted_fare, 0)}</div>
          </div>
        `;
      })
      .join("");

    body.innerHTML = sorted
      .map((p) => {
        const isSel = p.input.source_dataset === selectedSource;
        return `
          <tr class="${isSel ? "row-highlight" : ""}">
            <td>${escapeHtml(prettySource(p.input.source_dataset))}${isSel ? " ★" : ""}</td>
            <td><strong>${formatINR(p.predicted_fare)}</strong></td>
            <td>${formatINR(p.fare_range_80pct.low, 0)} – ${formatINR(p.fare_range_80pct.high, 0)}</td>
            <td>${(p.high_fare_probability * 100).toFixed(1)}%</td>
          </tr>
        `;
      })
      .join("");

    card.classList.remove("hidden");
  }

  // --------------------------------------------------------------------------
  // Delhi Rate Card Prediction Handler
  // --------------------------------------------------------------------------
  async function handleDelhiSubmit(e) {
    e.preventDefault();
    hideAlert($("delhiFormError"));

    const distEl = $("delhiDistance");
    clearFieldError(distEl, $("errDelhiDistance"));
    clearFieldError(null, $("errDelhiVehicle"));

    const checked = document.querySelector('input[name="delhi_vehicle"]:checked');
    const selectedVehicle = checked ? checked.value : "";
    if (!selectedVehicle) {
      setFieldError(null, $("errDelhiVehicle"), "Please choose a vehicle type.");
      return;
    }

    const raw = distEl.value.trim();
    const km = Number(raw);
    if (raw === "" || !Number.isFinite(km) || km <= 0 || km > 200) {
      setFieldError(distEl, $("errDelhiDistance"), "Distance must be between 0.1 and 200 km.");
      return;
    }

    const btn = $("delhiSubmitBtn");
    const spinner = $("delhiSpinner");
    const textEl = $("delhiSubmitText");
    setButtonLoading(btn, spinner, textEl, true, "Calculating…", "Calculate Official Fare");

    try {
      const vehicles = state.meta?.delhi_vehicles || ["auto_rickshaw", "taxi_non_ac", "taxi_ac"];
      const allResults = await Promise.all(
        vehicles.map((vehicle_type) =>
          apiFetch("/predict/delhi-rate-card", {
            method: "POST",
            body: JSON.stringify({ vehicle_type, distance_km: km }),
          })
        )
      );

      const selected =
        allResults.find((r) => r.vehicle_type === selectedVehicle) || allResults[0];

      renderDelhiResult(selected, allResults);
      addHistoryEntry({
        mode: "Delhi Rate Card",
        inputs: `${prettyDelhiVehicle(selected.vehicle_type)} • ${selected.distance_km} km`,
        fare: formatINR(selected.fare),
        extra: `${formatINR(selected.rate_per_km)} / km`,
        time: formatTime(),
      });
      scrollToResults();
    } catch (err) {
      showAlert($("delhiFormError"), err.message);
    } finally {
      setButtonLoading(btn, spinner, textEl, false, "Calculating…", "Calculate Official Fare");
    }
  }

  function renderDelhiResult(selected, allResults) {
    $("resultsEmpty").classList.add("hidden");
    $("mlResultPanel").classList.add("hidden");
    $("delhiResultPanel").classList.remove("hidden");

    $("delhiResultTime").textContent = `Updated ${formatTime()}`;
    $("delhiFareLabel").textContent = `Official ${prettyDelhiVehicle(selected.vehicle_type)} Fare`;
    $("delhiFareAmount").textContent = formatINR(selected.fare, 2);

    $("delhiInputPills").innerHTML = [
      prettyDelhiVehicle(selected.vehicle_type),
      `${selected.distance_km} km`,
      "Delhi Notification 2023",
    ]
      .map((p) => `<span class="pill">${escapeHtml(p)}</span>`)
      .join("");

    $("delhiExtrapWarning").classList.toggle("hidden", !selected.extrapolated);

    $("delhiVehicleName").textContent = prettyDelhiVehicle(selected.vehicle_type);
    $("delhiRatePerKm").textContent = `${formatINR(selected.rate_per_km, 2)} / km`;
    $("delhiDistEcho").textContent = `${selected.distance_km} km`;
    $("delhiTotalEcho").textContent = formatINR(selected.fare, 2);

    $("delhiCompareSubtitle").textContent =
      `Side-by-side official Delhi fares for a ${selected.distance_km} km trip.`;

    const ordered = [...allResults].sort((a, b) => a.fare - b.fare);
    $("delhiCompareGrid").innerHTML = ordered
      .map((r) => {
        const isSel = r.vehicle_type === selected.vehicle_type;
        return `
          <div class="dc-card ${isSel ? "selected" : ""}">
            <div class="dc-name">
              <span>${escapeHtml(prettyDelhiVehicle(r.vehicle_type))}</span>
              ${isSel ? '<span class="pill">Selected</span>' : ""}
            </div>
            <div class="dc-fare">${formatINR(r.fare, 2)}</div>
            <div class="dc-rate">${formatINR(r.rate_per_km, 2)} / km${
              r.extrapolated ? " • extrapolated" : ""
            }</div>
          </div>
        `;
      })
      .join("");
  }

  // --------------------------------------------------------------------------
  // Session History
  // --------------------------------------------------------------------------
  function loadHistory() {
    try {
      const saved = sessionStorage.getItem(HISTORY_KEY);
      state.history = saved ? JSON.parse(saved) : [];
    } catch {
      state.history = [];
    }
    renderHistory();
  }

  function addHistoryEntry(entry) {
    state.history.unshift(entry);
    state.history = state.history.slice(0, MAX_HISTORY);
    try {
      sessionStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
    } catch {
      // ignore storage errors
    }
    renderHistory();
  }

  function renderHistory() {
    const card = $("historyCard");
    const body = $("historyBody");
    if (!state.history.length) {
      card.classList.add("hidden");
      body.innerHTML = "";
      return;
    }
    card.classList.remove("hidden");
    body.innerHTML = state.history
      .map(
        (h) => `
        <tr>
          <td><span class="pill">${escapeHtml(h.mode)}</span></td>
          <td>${escapeHtml(h.inputs)}</td>
          <td><strong>${escapeHtml(h.fare)}</strong></td>
          <td>${escapeHtml(h.extra)}</td>
          <td>${escapeHtml(h.time)}</td>
        </tr>
      `
      )
      .join("");
  }

  // --------------------------------------------------------------------------
  // Bootstrap
  // --------------------------------------------------------------------------
  document.addEventListener("DOMContentLoaded", () => {
    initNavigation();
    initTabs();
    initFormControls();
    loadHistory();
    loadBackendInfo();

    $("mlPredictForm").addEventListener("submit", handleMlSubmit);
    $("compareCitiesBtn").addEventListener("click", handleCompareCities);
    $("delhiPredictForm").addEventListener("submit", handleDelhiSubmit);

    $("clearHistoryBtn").addEventListener("click", () => {
      state.history = [];
      try {
        sessionStorage.removeItem(HISTORY_KEY);
      } catch {
        // ignore
      }
      renderHistory();
    });
  });
})();
