/**
 * DOM controller for the CIN & LLPIN Checker UI.
 *
 * Security notes:
 * - Never uses innerHTML; all user input is inserted via textContent.
 * - CSV and copied TSV cells are escaped and protected against formula injection.
 * - Renders results in batches of 100 rows so 1,000+ lines stay responsive.
 */
(function () {
  "use strict";

  const checker = window.IdChecker;
  if (!checker) {
    throw new Error("parser.js must load before app.js");
  }

  const BATCH_SIZE = 100;
  const STAGGER_LIMIT = 10;
  const COUNT_DURATION_MS = 550;
  const EXPAND_CLOSE_MS = 340;
  const AUTOCYCLE_MS = 3000;
  const SEGMENT_ORDER = ["listing", "industry", "state", "year", "type", "serial"];

  const SAMPLE_BATCH = [
    "L17110MH1973PLC019786",
    "L17111TZ1994PLC004797",
    "U62013MH2023PTC411571",
    "U67190PN2021PTC206097",
    "U96906DC2026PTC477484",
    "U20299MR2026PTC477180",
    "U88900ME2026NPL476174",
    "U94990UW2026NPL261937",
    "U47912WR2026PTC298415",
    "U74900TG2014PTC093984",
    "U74999OR2012PTC015799",
    "U73100KA2026OPC233528",
    "AAA-1234",
    "abc9876",
    "L62013MH2023PTC411571",
    "  l17111tz1994plc004797  ",
    "U71200CG2026PTC021728",
    "L1711OMH2O23PLCO19786",
    "U62013MH0000PTC411571",
    "U62013MH2027PTC411571",
    "F01234",
    "A1B2C3D4E5F6G7H8I9J0K1L2M3N4O5P6Q7R8S9T0U1V2W3X4Y5",
  ].join("\n");

  const ANATOMY_INFO = {
    listing: {
      title: "Listing Status",
      positions: "Position 1",
      value: "L",
      description:
        "Shows whether the company is listed on a recognised stock exchange (L) or unlisted (U).",
      examples: "Values: L (Listed) · U (Unlisted). L with PTC or OPC triggers a warning.",
    },
    industry: {
      title: "Industry / NIC Activity Code",
      positions: "Positions 2–6",
      value: "17110",
      description:
        "A 5-digit National Industrial Classification (NIC) code assigned at incorporation. Older CINs keep codes from NIC-1987, 1998, or 2004 rather than NIC-2008.",
      examples: "Checked as 5 ASCII digits (0–9). Letter O suggests digit 0.",
    },
    state: {
      title: "State / RoC Jurisdiction Code",
      positions: "Positions 7–8",
      value: "MH",
      description:
        "A 2-letter code identifying the state, UT, or Registrar of Companies (RoC) office where the company was incorporated.",
      examples:
        "47 verified codes including TZ (Coimbatore), PN (Pune), legacy OR/TG/UR, and Feb 2026 RoCs: DC, ME, MR, UW, WR. CG is rejected with a suggestion for CT.",
    },
    year: {
      title: "Year of Incorporation",
      positions: "Positions 9–12",
      value: "1973",
      description:
        "The 4-digit calendar year the company was incorporated, checked from 1850 (first Indian Joint Stock Companies Act) through the current year.",
      examples: "Example: 1973, 2023, 2026. Year 0000 or next year is flagged as invalid.",
    },
    type: {
      title: "Company Type / Ownership Code",
      positions: "Positions 13–15",
      value: "PLC",
      description:
        "A 3-letter classification describing the legal category or ownership structure of the company.",
      examples:
        "12 codes: PTC, PLC, OPC, NPL, GOI, SGC, FTC, FLC, GAP, GAT, ULL, ULT.",
    },
    serial: {
      title: "RoC Registration Serial Number",
      positions: "Positions 16–21",
      value: "019786",
      description:
        "A 6-digit sequential number allotted by the Registrar of Companies upon incorporation.",
      examples: "Checked as 6 ASCII digits (0–9). Letter O suggests digit 0.",
    },
  };

  // DOM references
  const anatomyBtns = Array.from(document.querySelectorAll(".seg-btn"));
  const segIndicator = document.getElementById("seg-indicator");
  const anatomyDetail = document.getElementById("anatomy-detail");
  const spotlightCards = Array.from(document.querySelectorAll(".spotlight-card"));
  const textarea = document.getElementById("id-input");
  const inputError = document.getElementById("input-error");
  const lineCounter = document.getElementById("line-counter");
  const sweepBar = document.getElementById("sweep-bar");
  const checkBtn = document.getElementById("check-btn");
  const sampleBtn = document.getElementById("sample-btn");
  const emptySampleBtn = document.getElementById("empty-sample-btn");
  const clearBtn = document.getElementById("clear-btn");
  const emptyState = document.getElementById("empty-state");
  const resultsSection = document.getElementById("results-section");
  const resultsBody = document.getElementById("results-body");
  const filterEmpty = document.getElementById("filter-empty");
  const batchFooter = document.getElementById("batch-footer");
  const batchStatus = document.getElementById("batch-status");
  const loadMoreBtn = document.getElementById("load-more-btn");
  const showAllBtn = document.getElementById("show-all-btn");
  const copyBtn = document.getElementById("copy-btn");
  const exportBtn = document.getElementById("export-btn");
  const exportScope = document.getElementById("export-scope");
  const tabIndicator = document.getElementById("tab-indicator");
  const tabBtns = Array.from(document.querySelectorAll(".tab-btn"));

  const statTotal = document.getElementById("stat-total");
  const statEntities = document.getElementById("stat-entities");
  const statValid = document.getElementById("stat-valid");
  const statWarnings = document.getElementById("stat-warnings");
  const statInvalid = document.getElementById("stat-invalid");
  const statDuplicates = document.getElementById("stat-duplicates");
  const tabCountAll = document.getElementById("tab-count-all");
  const tabCountValid = document.getElementById("tab-count-valid");
  const tabCountInvalid = document.getElementById("tab-count-invalid");

  // Application state
  let currentParsed = null;
  let currentFilter = "all";
  let filteredRows = [];
  let renderedCount = 0;
  let expandedLines = new Set();
  let closingTimers = new Map();
  let copyResetTimer = null;
  let countAnimFrame = null;
  let activeSegmentKey = null;
  let autoCycleTimer = null;
  let autoCycleStopped = false;
  let resizeFrame = null;

  /**
   * Minimal safe DOM helper using textContent for strings.
   */
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === "className") {
          node.className = value;
        } else if (key === "text") {
          node.textContent = value;
        } else if (key === "dataset") {
          for (const [dk, dv] of Object.entries(value)) {
            node.dataset[dk] = dv;
          }
        } else if (key.startsWith("on") && typeof value === "function") {
          node.addEventListener(key.slice(2).toLowerCase(), value);
        } else {
          node.setAttribute(key, value === true ? "" : String(value));
        }
      }
    }
    if (children) {
      for (const child of children) {
        if (child === null || child === undefined || child === false) continue;
        node.appendChild(
          typeof child === "string" || typeof child === "number"
            ? document.createTextNode(String(child))
            : child
        );
      }
    }
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  // --------------------------------------------------------------------------
  // Cursor spotlight inside Anatomy, Input, and Results cards
  // --------------------------------------------------------------------------
  for (const card of spotlightCards) {
    let rafId = null;
    let nextX = 0;
    let nextY = 0;

    card.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse" || prefersReducedMotion()) return;
      card.classList.add("is-lit");
    });

    card.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || prefersReducedMotion()) return;
      const rect = card.getBoundingClientRect();
      nextX = event.clientX - rect.left;
      nextY = event.clientY - rect.top;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        card.style.setProperty("--mx", `${nextX}px`);
        card.style.setProperty("--my", `${nextY}px`);
      });
    });

    card.addEventListener("pointerleave", () => {
      card.classList.remove("is-lit");
    });
  }

  // --------------------------------------------------------------------------
  // Anatomy strip (auto-cycles every 3s, sliding indicator, pauses on use)
  // --------------------------------------------------------------------------
  function positionSegIndicator(instant) {
    const activeBtn = anatomyBtns.find((btn) => btn.dataset.segment === activeSegmentKey);
    if (!activeBtn || activeBtn.offsetWidth === 0 || !segIndicator) return;

    const x = activeBtn.offsetLeft;
    // Match active button's subtle -3px lift so highlight glides seamlessly.
    const y = activeBtn.offsetTop - (prefersReducedMotion() ? 0 : 3);
    const width = activeBtn.offsetWidth;
    const height = activeBtn.offsetHeight;

    if (instant || prefersReducedMotion()) {
      segIndicator.style.transition = "none";
      segIndicator.style.width = `${width}px`;
      segIndicator.style.height = `${height}px`;
      segIndicator.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      segIndicator.classList.add("is-ready");
      void segIndicator.offsetWidth;
      segIndicator.style.transition = "";
    } else {
      segIndicator.style.width = `${width}px`;
      segIndicator.style.height = `${height}px`;
      segIndicator.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      segIndicator.classList.add("is-ready");
    }
  }

  function stopAutoCycle() {
    autoCycleStopped = true;
    anatomyDetail.setAttribute("aria-live", "polite");
    if (autoCycleTimer !== null) {
      clearInterval(autoCycleTimer);
      autoCycleTimer = null;
    }
  }

  function startAutoCycle() {
    if (autoCycleStopped || prefersReducedMotion() || autoCycleTimer !== null) return;
    autoCycleTimer = setInterval(() => {
      if (autoCycleStopped || prefersReducedMotion()) {
        stopAutoCycle();
        return;
      }
      const idx = SEGMENT_ORDER.indexOf(activeSegmentKey);
      const nextKey = SEGMENT_ORDER[(idx + 1) % SEGMENT_ORDER.length];
      renderAnatomy(nextKey, true);
    }, AUTOCYCLE_MS);
  }

  function renderAnatomy(key, animate) {
    const info = ANATOMY_INFO[key];
    if (!info) return;
    if (key === activeSegmentKey && animate !== false) return;
    activeSegmentKey = key;

    for (const btn of anatomyBtns) {
      const active = btn.dataset.segment === key;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-expanded", String(active));
    }

    positionSegIndicator(animate === false);

    clearNode(anatomyDetail);
    anatomyDetail.appendChild(
      el("p", { className: "anatomy-detail-title" }, [
        info.title,
        el("span", { className: "tag mono", text: info.positions }),
        el("span", { className: "tag mono", text: info.value }),
      ])
    );
    anatomyDetail.appendChild(
      el("p", { className: "anatomy-detail-body", text: info.description })
    );
    anatomyDetail.appendChild(
      el("p", { className: "anatomy-detail-examples", text: info.examples })
    );

    if (animate !== false && !prefersReducedMotion()) {
      anatomyDetail.classList.remove("is-switching");
      void anatomyDetail.offsetWidth;
      anatomyDetail.classList.add("is-switching");
    }
  }

  for (const btn of anatomyBtns) {
    btn.addEventListener("click", () => {
      stopAutoCycle();
      renderAnatomy(btn.dataset.segment);
    });
    btn.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") {
        stopAutoCycle();
        renderAnatomy(btn.dataset.segment);
      }
    });
    btn.addEventListener("focus", () => {
      stopAutoCycle();
      renderAnatomy(btn.dataset.segment);
    });
  }

  // --------------------------------------------------------------------------
  // Input helpers
  // --------------------------------------------------------------------------
  function updateLineCounter() {
    const raw = textarea.value;
    if (!raw.trim()) {
      lineCounter.textContent = "0 lines";
      return;
    }
    const nonEmpty = raw.split(/\r?\n/).filter((line) => line.trim() !== "").length;
    lineCounter.textContent = nonEmpty === 1 ? "1 line" : `${nonEmpty.toLocaleString("en-IN")} lines`;
  }

  function clearClosingTimers() {
    for (const timer of closingTimers.values()) {
      clearTimeout(timer);
    }
    closingTimers.clear();
  }

  function clearInputError() {
    textarea.classList.remove("is-error", "is-shaking");
    inputError.hidden = true;
    inputError.textContent = "";
  }

  function showEmptyInputError() {
    textarea.classList.add("is-error");
    inputError.textContent = "✕ Please paste at least one CIN or LLPIN before checking.";
    inputError.hidden = false;

    if (!prefersReducedMotion()) {
      textarea.classList.remove("is-shaking");
      void textarea.offsetWidth;
      textarea.classList.add("is-shaking");
    }
    textarea.focus();
  }

  function triggerVerificationSweep() {
    if (!sweepBar || prefersReducedMotion()) return;
    sweepBar.classList.remove("is-sweeping");
    void sweepBar.offsetWidth;
    sweepBar.classList.add("is-sweeping");
  }

  function runCheck() {
    const parsed = checker.parseList(textarea.value);
    clearClosingTimers();

    if (parsed.summary.total === 0) {
      currentParsed = null;
      filteredRows = [];
      renderedCount = 0;
      expandedLines.clear();
      clearNode(resultsBody);
      resultsSection.hidden = true;
      emptyState.hidden = false;
      tabIndicator.classList.remove("is-ready");
      showEmptyInputError();
      return;
    }

    clearInputError();
    currentParsed = parsed;
    expandedLines.clear();
    emptyState.hidden = true;
    resultsSection.hidden = false;

    triggerVerificationSweep();
    updateSummary(true);
    applyFilter(currentFilter, { animateRows: true });
    positionTabIndicator(true);
  }

  function loadSampleBatch() {
    clearInputError();
    textarea.value = SAMPLE_BATCH;
    updateLineCounter();
    currentFilter = "all";
    runCheck();
    resultsSection.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "nearest" });
  }

  function clearAll() {
    clearInputError();
    clearClosingTimers();
    cancelCountAnimation();
    textarea.value = "";
    updateLineCounter();
    currentParsed = null;
    filteredRows = [];
    renderedCount = 0;
    expandedLines.clear();
    clearNode(resultsBody);
    resultsSection.hidden = true;
    emptyState.hidden = false;
    tabIndicator.classList.remove("is-ready");
    if (sweepBar) sweepBar.classList.remove("is-sweeping");
    textarea.focus();
  }

  function prefersReducedMotion() {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  // --------------------------------------------------------------------------
  // Summary count-up & sliding tab indicator
  // --------------------------------------------------------------------------
  function cancelCountAnimation() {
    if (countAnimFrame !== null) {
      cancelAnimationFrame(countAnimFrame);
      countAnimFrame = null;
    }
  }

  function animateSummaryNumbers(targets) {
    cancelCountAnimation();

    if (prefersReducedMotion()) {
      statTotal.textContent = targets.total.toLocaleString("en-IN");
      statValid.textContent = targets.valid.toLocaleString("en-IN");
      statInvalid.textContent = targets.invalid.toLocaleString("en-IN");
      return;
    }

    const startTime = performance.now();
    function step(now) {
      const raw = (now - startTime) / COUNT_DURATION_MS;
      const t = raw >= 1 ? 1 : raw;
      const eased = 1 - Math.pow(1 - t, 3);

      statTotal.textContent = Math.round(targets.total * eased).toLocaleString("en-IN");
      statValid.textContent = Math.round(targets.valid * eased).toLocaleString("en-IN");
      statInvalid.textContent = Math.round(targets.invalid * eased).toLocaleString("en-IN");

      if (t < 1) {
        countAnimFrame = requestAnimationFrame(step);
      } else {
        countAnimFrame = null;
      }
    }

    countAnimFrame = requestAnimationFrame(step);
  }

  function updateSummary(animate) {
    const s = currentParsed.summary;
    statEntities.textContent = `${s.companies.toLocaleString("en-IN")} ${
      s.companies === 1 ? "company" : "companies"
    } · ${s.llps.toLocaleString("en-IN")} ${s.llps === 1 ? "LLP" : "LLPs"}`;

    statWarnings.textContent = `${s.warnings.toLocaleString("en-IN")} with ${
      s.warnings === 1 ? "warning" : "warnings"
    }`;

    statDuplicates.textContent = `${s.duplicates.toLocaleString("en-IN")} ${
      s.duplicates === 1 ? "duplicate" : "duplicates"
    }`;

    tabCountAll.textContent = s.total.toLocaleString("en-IN");
    tabCountValid.textContent = s.valid.toLocaleString("en-IN");
    tabCountInvalid.textContent = s.invalid.toLocaleString("en-IN");

    if (animate) {
      animateSummaryNumbers(s);
    } else {
      statTotal.textContent = s.total.toLocaleString("en-IN");
      statValid.textContent = s.valid.toLocaleString("en-IN");
      statInvalid.textContent = s.invalid.toLocaleString("en-IN");
    }
  }

  function positionTabIndicator(instant) {
    const activeBtn = tabBtns.find((btn) => btn.dataset.filter === currentFilter);
    if (!activeBtn || activeBtn.offsetWidth === 0) return;

    const x = activeBtn.offsetLeft;
    const y = activeBtn.offsetTop + activeBtn.offsetHeight - 3;
    const width = activeBtn.offsetWidth;

    if (instant || prefersReducedMotion()) {
      tabIndicator.style.transition = "none";
      tabIndicator.style.width = `${width}px`;
      tabIndicator.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      tabIndicator.classList.add("is-ready");
      void tabIndicator.offsetWidth;
      tabIndicator.style.transition = "";
    } else {
      tabIndicator.style.width = `${width}px`;
      tabIndicator.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      tabIndicator.classList.add("is-ready");
    }
  }

  function getFilteredRows(filter) {
    if (!currentParsed) return [];
    if (filter === "valid") return currentParsed.results.filter((r) => r.valid);
    if (filter === "invalid") return currentParsed.results.filter((r) => !r.valid);
    return currentParsed.results;
  }

  function updateExportLabels() {
    if (!currentParsed) return;
    const total = currentParsed.summary.total;
    const count = filteredRows.length;
    const scopeWord =
      currentFilter === "all"
        ? `all ${count.toLocaleString("en-IN")}`
        : `filtered ${currentFilter} (${count.toLocaleString("en-IN")} of ${total.toLocaleString(
            "en-IN"
          )})`;

    exportBtn.disabled = count === 0;
    copyBtn.disabled = count === 0;
    exportBtn.textContent =
      currentFilter === "all"
        ? `Export CSV (All ${count.toLocaleString("en-IN")})`
        : `Export CSV (${capitalize(currentFilter)} ${count.toLocaleString("en-IN")})`;
    if (!copyResetTimer) {
      copyBtn.textContent =
        currentFilter === "all"
          ? `Copy (All ${count.toLocaleString("en-IN")})`
          : `Copy (${capitalize(currentFilter)} ${count.toLocaleString("en-IN")})`;
    }
    exportScope.textContent =
      count === 0
        ? "No rows in the current filter to export or copy."
        : `Copy and CSV export include ${scopeWord} ${count === 1 ? "row" : "rows"}.`;
  }

  function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function applyFilter(filter, options) {
    const opts = options || {};
    currentFilter = filter;
    clearClosingTimers();

    for (const btn of tabBtns) {
      const active = btn.dataset.filter === filter;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }

    filteredRows = getFilteredRows(filter);
    renderedCount = 0;
    clearNode(resultsBody);
    filterEmpty.hidden = filteredRows.length > 0;
    updateExportLabels();
    positionTabIndicator(false);
    renderNextBatch(BATCH_SIZE, { animateFirstTen: opts.animateRows !== false });
  }

  // --------------------------------------------------------------------------
  // Rendering helpers (strictly textContent, zero innerHTML)
  // --------------------------------------------------------------------------
  function buildHighlightedId(row) {
    const text = row.formatted || row.input;
    const container = el("div", { className: "id-display" });

    // If formatted differs from raw input (e.g. ABC9876 -> ABC-9876), show
    // formatted code cleanly and note the original input below in a tag.
    if (row.formatted !== row.input) {
      container.textContent = row.formatted;
      return container;
    }

    const marks = new Array(text.length).fill(null);

    // Warnings first, then errors so errors take visual precedence.
    for (const warn of row.warnings) {
      if (warn.end > warn.start) {
        for (let i = warn.start; i < Math.min(warn.end, text.length); i++) {
          marks[i] = "warn";
        }
      }
    }
    for (const err of row.errors) {
      if (err.end > err.start) {
        for (let i = err.start; i < Math.min(err.end, text.length); i++) {
          marks[i] = "err";
        }
      }
    }

    let i = 0;
    while (i < text.length) {
      const kind = marks[i];
      let j = i + 1;
      while (j < text.length && marks[j] === kind) {
        j++;
      }
      const chunk = text.slice(i, j);
      if (kind === "err") {
        container.appendChild(
          el("span", { className: "char-err", title: "Invalid segment", text: chunk })
        );
      } else if (kind === "warn") {
        container.appendChild(
          el("span", { className: "char-warn", title: "Warning segment", text: chunk })
        );
      } else {
        container.appendChild(document.createTextNode(chunk));
      }
      i = j;
    }

    return container;
  }

  function buildStatusBadge(row) {
    if (!row.valid) {
      return el("span", { className: "status-badge status-invalid" }, [
        el("span", { className: "error-dot", "aria-hidden": "true" }),
        el("span", { "aria-hidden": "true", text: "✕" }),
        "Invalid",
      ]);
    }
    if (row.warnings.length > 0) {
      return el("span", { className: "status-badge status-warn" }, [
        el("span", { "aria-hidden": "true", text: "!" }),
        "Matches (warn)",
      ]);
    }
    return el("span", { className: "status-badge status-valid" }, [
      el("span", { "aria-hidden": "true", text: "✓" }),
      "Matches",
    ]);
  }

  function renderFieldText(value) {
    const isNa = value === "Not applicable";
    return el("span", {
      className: isNa ? "cell-value cell-na" : "cell-value",
      text: String(value),
    });
  }

  function getSegmentsForRow(row) {
    const errorByField = new Map();
    const warnByField = new Map();
    for (const e of row.errors) errorByField.set(e.field, e);
    for (const w of row.warnings) warnByField.set(w.field, w);

    const text = row.input;
    const isLengthError = errorByField.has("length");
    const isForeignError = errorByField.has("foreignId");

    if (isLengthError || isForeignError) {
      const issue = errorByField.get("length") || errorByField.get("foreignId");
      return [
        {
          label: isForeignError ? "Foreign entity ID" : "Full input",
          positions: issue.positions,
          value: text,
          state: "err",
          desc: issue.message,
        },
      ];
    }

    // LLPIN (length 7 or 8 with hyphen at pos 4)
    if ((text.length === 8 && text[3] === "-") || text.length === 7) {
      const isNoHyphen = text.length === 7;
      const prefix = text.slice(0, 3);
      const digits = isNoHyphen ? text.slice(3, 7) : text.slice(4, 8);
      const prefixErr = errorByField.get("prefix");
      const sepWarn = warnByField.get("separator");
      const digitErr = errorByField.get("number");

      return [
        {
          label: "LLPIN prefix",
          positions: "positions 1–3",
          value: prefix,
          state: prefixErr ? "err" : "ok",
          desc: prefixErr ? prefixErr.message : "3 sequential letters (A–Z).",
        },
        {
          label: "Separator",
          positions: isNoHyphen ? "after position 3" : "position 4",
          value: isNoHyphen ? "(missing)" : "-",
          state: sepWarn ? "warn" : "ok",
          desc: sepWarn ? sepWarn.message : "Hyphen separator.",
        },
        {
          label: "LLPIN digits",
          positions: isNoHyphen ? "positions 4–7" : "positions 5–8",
          value: digits,
          state: digitErr ? "err" : "ok",
          desc: digitErr ? digitErr.message : "4 sequential digits (0–9).",
        },
      ];
    }

    // Standard 21-character CIN
    const listingErr = errorByField.get("listed");
    const listingWarn = warnByField.get("listed");
    const indErr = errorByField.get("industry");
    const stateErr = errorByField.get("state");
    const yearErr = errorByField.get("year");
    const typeErr = errorByField.get("companyType");
    const serialErr = errorByField.get("serial");

    return [
      {
        label: "Listing status",
        positions: "position 1",
        value: text.slice(0, 1),
        state: listingErr ? "err" : listingWarn ? "warn" : "ok",
        desc: listingErr
          ? listingErr.message
          : listingWarn
          ? listingWarn.message
          : row.listed,
      },
      {
        label: "Industry (NIC)",
        positions: "positions 2–6",
        value: text.slice(1, 6),
        state: indErr ? "err" : "ok",
        desc: indErr ? indErr.message : "5-digit NIC code (format only).",
      },
      {
        label: "State / RoC",
        positions: "positions 7–8",
        value: text.slice(6, 8),
        state: stateErr ? "err" : "ok",
        desc: stateErr ? stateErr.message : `${row.state} — ${row.roc}`,
      },
      {
        label: "Year",
        positions: "positions 9–12",
        value: text.slice(8, 12),
        state: yearErr ? "err" : "ok",
        desc: yearErr ? yearErr.message : `Incorporated ${row.year}`,
      },
      {
        label: "Company type",
        positions: "positions 13–15",
        value: text.slice(12, 15),
        state: typeErr ? "err" : "ok",
        desc: typeErr ? typeErr.message : row.companyType,
      },
      {
        label: "RoC serial no.",
        positions: "positions 16–21",
        value: text.slice(15, 21),
        state: serialErr ? "err" : "ok",
        desc: serialErr ? serialErr.message : "6-digit sequential number.",
      },
    ];
  }

  function buildDetailRow(row, startOpen) {
    const detailId = `detail-${row.lineNumber}`;
    const segments = getSegmentsForRow(row);

    const grid = el(
      "div",
      { className: "detail-grid" },
      segments.map((seg) =>
        el(
          "div",
          {
            className: `seg-card is-${seg.state}`,
          },
          [
            el("div", { className: "seg-card-top" }, [
              el("span", { text: `${seg.label} (${seg.positions})` }),
              el("span", {
                className: "seg-card-state",
                text:
                  seg.state === "err"
                    ? "✕ Invalid"
                    : seg.state === "warn"
                    ? "! Warning"
                    : "✓ OK",
              }),
            ]),
            el("p", { className: "seg-card-value", text: seg.value }),
            el("p", { className: "seg-card-desc", text: seg.desc }),
          ]
        )
      )
    );

    const panelChildren = [
      el("p", {
        className: "detail-heading",
        text: `Segment breakdown — Line ${row.lineNumber}`,
      }),
      grid,
    ];

    if (row.formatted !== row.input) {
      panelChildren.push(
        el("p", {
          className: "muted-text",
          text: `Entered as "${row.input}" and normalised to "${row.formatted}".`,
        })
      );
    }

    if (row.duplicateOf !== null) {
      panelChildren.push(
        el("p", {
          className: "muted-text",
          text: `Duplicate of line ${row.duplicateOf}.`,
        })
      );
    }

    if (row.errors.length > 0 || row.warnings.length > 0) {
      panelChildren.push(
        el("p", {
          className: "detail-heading",
          text: "Findings",
          style: "margin-top: 0.75rem;",
        })
      );

      const list = el("ul", { className: "issue-list" });
      for (const err of row.errors) {
        list.appendChild(
          el("li", { className: "issue-item issue-error" }, [
            el("span", {
              className: "issue-meta",
              text: `✕ Error · ${err.positions}`,
            }),
            el("span", { text: err.message }),
          ])
        );
      }
      for (const warn of row.warnings) {
        list.appendChild(
          el("li", { className: "issue-item issue-warning" }, [
            el("span", {
              className: "issue-meta",
              text: `! Warning · ${warn.positions}`,
            }),
            el("span", { text: warn.message }),
          ])
        );
      }
      panelChildren.push(list);
    }

    const panel = el("div", { className: "detail-panel" }, panelChildren);
    const collapse = el(
      "div",
      { className: `detail-collapse${startOpen ? " is-open" : ""}` },
      [
        el("div", { className: "detail-collapse-inner" }, [
          el("div", { className: "detail-panel-wrap" }, [panel]),
        ]),
      ]
    );

    return el(
      "tr",
      {
        id: detailId,
        className: "detail-row",
        dataset: { detailFor: String(row.lineNumber) },
      },
      [el("td", { colspan: 9 }, [collapse])]
    );
  }

  function buildRowElement(row, staggerIndex) {
    const isExpanded = expandedLines.has(row.lineNumber);
    const rowStateClass = !row.valid
      ? "is-invalid"
      : row.warnings.length > 0
      ? "has-warning"
      : "is-valid";
    const enterClass =
      typeof staggerIndex === "number" && !prefersReducedMotion()
        ? " is-entering"
        : "";

    const idMeta = [];
    if (row.formatted !== row.input) {
      idMeta.push(
        el("span", {
          className: "tag tag-fmt mono",
          text: `Input: ${row.input}`,
        })
      );
    }
    if (row.duplicateOf !== null) {
      idMeta.push(
        el("span", {
          className: "tag tag-dup",
          text: `Duplicate of line ${row.duplicateOf}`,
        })
      );
    }

    const idChildren = [buildHighlightedId(row)];
    if (idMeta.length > 0) {
      idChildren.push(el("div", { className: "id-meta" }, idMeta));
    }
    if (row.errors.length > 0) {
      idChildren.push(
        el("p", {
          className: "inline-reason",
          text: `✕ ${row.errors[0].message}${
            row.errors.length > 1 ? ` (+${row.errors.length - 1} more)` : ""
          }`,
        })
      );
    } else if (row.warnings.length > 0) {
      idChildren.push(
        el("p", {
          className: "inline-warning",
          text: `! ${row.warnings[0].message}`,
        })
      );
    }

    const stateContent =
      row.state === "Not applicable"
        ? renderFieldText("Not applicable")
        : el("span", { className: "cell-value" }, [
            el("span", { text: row.state }),
            el("span", { className: "cell-sub", text: row.roc }),
          ]);

    const expandBtn = el(
      "button",
      {
        type: "button",
        className: "expand-btn",
        "aria-expanded": String(isExpanded),
        "aria-controls": `detail-${row.lineNumber}`,
        onClick: (event) => {
          event.stopPropagation();
          toggleRowDetails(row, tr, expandBtn);
        },
      },
      [
        el("span", { className: "expand-chevron", "aria-hidden": "true", text: "▸" }),
        el("span", { text: isExpanded ? "Hide" : "Details" }),
      ]
    );

    const tr = el(
      "tr",
      {
        className: `result-row ${rowStateClass}${isExpanded ? " is-expanded" : ""}${enterClass}`,
        dataset: { line: String(row.lineNumber) },
        onClick: (event) => {
          // Let users select and copy identifier text without toggling.
          const selection = window.getSelection ? window.getSelection().toString() : "";
          if (selection) return;
          if (event.target.closest("button, a, input, textarea")) return;
          toggleRowDetails(row, tr, expandBtn);
        },
      },
      [
        el("td", { className: "col-line mono", text: `#${row.lineNumber}` }),
        el("td", { className: "col-id" }, idChildren),
        el("td", { className: "col-status" }, [buildStatusBadge(row)]),
        el("td", { className: "col-entity", dataset: { label: "Entity" } }, [
          renderFieldText(row.entity),
        ]),
        el("td", { className: "col-listed", dataset: { label: "Listed" } }, [
          renderFieldText(row.listed),
        ]),
        el("td", { className: "col-state", dataset: { label: "State / RoC" } }, [stateContent]),
        el("td", { className: "col-year mono", dataset: { label: "Year" } }, [
          renderFieldText(row.year),
        ]),
        el("td", { className: "col-type", dataset: { label: "Company type" } }, [
          renderFieldText(row.companyType),
        ]),
        el("td", { className: "col-action" }, [expandBtn]),
      ]
    );

    if (enterClass) {
      tr.style.setProperty("--stagger-i", String(staggerIndex));
    }

    return tr;
  }

  function toggleRowDetails(row, tr, expandBtn) {
    const key = row.lineNumber;
    const existing = tr.nextElementSibling;
    const hasDetail =
      existing &&
      existing.classList.contains("detail-row") &&
      existing.dataset.detailFor === String(key);

    if (closingTimers.has(key)) {
      // Rapid toggle back open while closing animation is running.
      clearTimeout(closingTimers.get(key));
      closingTimers.delete(key);
      if (hasDetail) {
        const collapse = existing.querySelector(".detail-collapse");
        if (collapse) collapse.classList.add("is-open");
        expandedLines.add(key);
        tr.classList.add("is-expanded");
        expandBtn.setAttribute("aria-expanded", "true");
        expandBtn.lastChild.textContent = "Hide";
        return;
      }
    }

    if (hasDetail && expandedLines.has(key)) {
      expandedLines.delete(key);
      tr.classList.remove("is-expanded");
      expandBtn.setAttribute("aria-expanded", "false");
      expandBtn.lastChild.textContent = "Details";

      if (prefersReducedMotion()) {
        existing.remove();
        return;
      }

      const collapse = existing.querySelector(".detail-collapse");
      if (collapse) {
        collapse.classList.remove("is-open");
      }
      const timer = setTimeout(() => {
        closingTimers.delete(key);
        if (existing.parentNode) {
          existing.remove();
        }
      }, EXPAND_CLOSE_MS);
      closingTimers.set(key, timer);
    } else {
      const reduced = prefersReducedMotion();
      const detailTr = buildDetailRow(row, reduced);
      tr.parentNode.insertBefore(detailTr, tr.nextSibling);
      expandedLines.add(key);
      tr.classList.add("is-expanded");
      expandBtn.setAttribute("aria-expanded", "true");
      expandBtn.lastChild.textContent = "Hide";

      if (!reduced) {
        const collapse = detailTr.querySelector(".detail-collapse");
        if (collapse) {
          // Double rAF guarantees the browser paints 0fr before animating to 1fr
          // even inside a freshly inserted desktop table row.
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (expandedLines.has(key) && collapse.isConnected) {
                collapse.classList.add("is-open");
              }
            });
          });
        }
      }
    }
  }

  function renderNextBatch(count, options) {
    const opts = options || {};
    const animate = Boolean(opts.animateFirstTen && renderedCount === 0);
    const end = Math.min(renderedCount + count, filteredRows.length);
    const fragment = document.createDocumentFragment();

    for (let i = renderedCount; i < end; i++) {
      const row = filteredRows[i];
      const staggerIndex = animate && i < STAGGER_LIMIT ? i : null;
      fragment.appendChild(buildRowElement(row, staggerIndex));
      if (expandedLines.has(row.lineNumber)) {
        fragment.appendChild(buildDetailRow(row, true));
      }
    }

    resultsBody.appendChild(fragment);
    renderedCount = end;

    const remaining = filteredRows.length - renderedCount;
    if (filteredRows.length === 0) {
      batchFooter.hidden = true;
      return;
    }

    batchFooter.hidden = false;
    batchStatus.textContent = `Showing ${renderedCount.toLocaleString(
      "en-IN"
    )} of ${filteredRows.length.toLocaleString("en-IN")} rows`;
    loadMoreBtn.hidden = remaining <= 0;
    showAllBtn.hidden = remaining <= 0;
    if (remaining > 0) {
      loadMoreBtn.textContent = `Show ${Math.min(BATCH_SIZE, remaining)} more`;
      showAllBtn.textContent = `Show all remaining (${remaining.toLocaleString("en-IN")})`;
    }
  }

  // --------------------------------------------------------------------------
  // CSV Export & Copy (with formula-injection protection)
  // --------------------------------------------------------------------------
  const EXPORT_HEADERS = [
    "Line",
    "Input",
    "Formatted",
    "Status",
    "Duplicate Of",
    "Entity",
    "Listed",
    "State",
    "RoC",
    "Year",
    "Company Type",
    "Errors",
    "Warnings",
  ];

  function neutralizeFormula(str) {
    // Prefix values starting with spreadsheet formula characters (even after whitespace)
    // so Excel / Google Sheets treat pasted garbage input strictly as plain text.
    if (/^\s*[=+\-@\t\r]/.test(str)) {
      return `'${str}`;
    }
    return str;
  }

  function escapeCsvCell(raw) {
    const str = neutralizeFormula(String(raw == null ? "" : raw));
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function escapeTsvCell(raw) {
    const str = neutralizeFormula(String(raw == null ? "" : raw));
    return str.replace(/[\t\r\n]+/g, " ");
  }

  function rowToArray(row) {
    return [
      row.lineNumber,
      row.input,
      row.formatted,
      row.statusMessage,
      row.duplicateOf !== null ? `Line ${row.duplicateOf}` : "",
      row.entity,
      row.listed,
      row.state,
      row.roc,
      row.year,
      row.companyType,
      row.errors.map((e) => `[${e.positions}] ${e.message}`).join(" | "),
      row.warnings.map((w) => `[${w.positions}] ${w.message}`).join(" | "),
    ];
  }

  function exportCsv() {
    if (filteredRows.length === 0) return;

    const lines = [EXPORT_HEADERS.map(escapeCsvCell).join(",")];
    for (const row of filteredRows) {
      lines.push(rowToArray(row).map(escapeCsvCell).join(","));
    }

    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cin-llpin-check-${currentFilter}-${filteredRows.length}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copyRows() {
    if (filteredRows.length === 0) return;

    const lines = [EXPORT_HEADERS.map(escapeTsvCell).join("\t")];
    for (const row of filteredRows) {
      lines.push(rowToArray(row).map(escapeTsvCell).join("\t"));
    }
    const text = lines.join("\n");

    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (_err) {
        copied = false;
      }
    }

    if (!copied) {
      const helper = document.createElement("textarea");
      helper.value = text;
      helper.setAttribute("readonly", "");
      helper.style.position = "fixed";
      helper.style.left = "-9999px";
      document.body.appendChild(helper);
      helper.select();
      try {
        copied = document.execCommand("copy");
      } catch (_err) {
        copied = false;
      }
      helper.remove();
    }

    if (copied) {
      clearTimeout(copyResetTimer);
      copyBtn.classList.add("is-copied");
      copyBtn.textContent = "✓ Copied";
      exportScope.textContent = `Copied ${filteredRows.length.toLocaleString("en-IN")} ${
        currentFilter === "all" ? "" : `${currentFilter} `
      }${filteredRows.length === 1 ? "row" : "rows"} to clipboard.`;
      copyResetTimer = setTimeout(() => {
        copyResetTimer = null;
        copyBtn.classList.remove("is-copied");
        updateExportLabels();
      }, 2000);
    } else {
      exportScope.textContent = "Could not copy automatically — please use Export CSV instead.";
    }
  }

  // --------------------------------------------------------------------------
  // Event wiring
  // --------------------------------------------------------------------------
  textarea.addEventListener("input", () => {
    clearInputError();
    updateLineCounter();
  });
  textarea.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      runCheck();
    }
  });

  checkBtn.addEventListener("click", runCheck);
  sampleBtn.addEventListener("click", loadSampleBatch);
  emptySampleBtn.addEventListener("click", loadSampleBatch);
  clearBtn.addEventListener("click", clearAll);

  loadMoreBtn.addEventListener("click", () => renderNextBatch(BATCH_SIZE));
  showAllBtn.addEventListener("click", () =>
    renderNextBatch(filteredRows.length - renderedCount)
  );

  copyBtn.addEventListener("click", copyRows);
  exportBtn.addEventListener("click", exportCsv);

  for (let i = 0; i < tabBtns.length; i++) {
    const btn = tabBtns[i];
    btn.addEventListener("click", () => applyFilter(btn.dataset.filter));
    btn.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const dir = event.key === "ArrowRight" ? 1 : -1;
        const nextIndex = (i + dir + tabBtns.length) % tabBtns.length;
        tabBtns[nextIndex].focus();
        applyFilter(tabBtns[nextIndex].dataset.filter);
      }
    });
  }

  window.addEventListener("resize", () => {
    if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = null;
      positionSegIndicator(true);
      if (currentParsed) {
        positionTabIndicator(true);
      }
    });
  });

  // Initial state
  renderAnatomy("listing", false);
  updateLineCounter();
  startAutoCycle();

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      positionSegIndicator(true);
      if (currentParsed) {
        positionTabIndicator(true);
      }
    });
  }
})();
