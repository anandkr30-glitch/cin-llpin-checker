/**
 * Pure parsing and format-checking module for Indian CIN and LLPIN numbers.
 *
 * No DOM code — works in both the browser (window.IdChecker) and Node.js
 * (module.exports).
 *
 * Important: Matching these patterns only checks format. It does NOT confirm
 * that an entity exists, is registered, or is active in MCA records.
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.IdChecker = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const FORMAT_DISCLAIMER =
    "A matching format does not prove that a company or LLP exists, is active, or is registered with the MCA.";

  const MIN_INCORPORATION_YEAR = 1850; // Joint Stock Companies Act, 1850

  /**
   * 47 verified 2-letter state / UT / RoC jurisdiction codes (CIN positions 7–8).
   * Each entry includes the state/UT name and, where helpful, the RoC office.
   *
   * Includes the 5 new RoC codes effective 16 February 2026:
   *   DC (Delhi-II), ME (Nagpur), MR (Mumbai-II), UW (Uttar Pradesh-II / Noida), WR (Kolkata-II)
   * As well as sub-jurisdiction and legacy/current pairs:
   *   PN (Pune), TZ (Coimbatore), OR/OD (Odisha), TG/TS (Telangana), UR/UT (Uttarakhand).
   */
  const STATE_CODES = Object.freeze({
    AN: { state: "Andaman and Nicobar Islands", roc: "RoC Andaman" },
    AP: { state: "Andhra Pradesh", roc: "RoC Vijayawada" },
    AR: { state: "Arunachal Pradesh", roc: "RoC Shillong" },
    AS: { state: "Assam", roc: "RoC Guwahati" },
    BR: { state: "Bihar", roc: "RoC Patna" },
    CH: { state: "Chandigarh", roc: "RoC Chandigarh" },
    CT: { state: "Chhattisgarh", roc: "RoC Chhattisgarh" },
    DC: { state: "Delhi", roc: "RoC Delhi-II (from 16 Feb 2026)" },
    DD: { state: "Daman and Diu", roc: "RoC Ahmedabad" },
    DL: { state: "Delhi", roc: "RoC Delhi-I / legacy Delhi" },
    DN: { state: "Dadra and Nagar Haveli", roc: "RoC Ahmedabad" },
    GA: { state: "Goa", roc: "RoC Goa" },
    GJ: { state: "Gujarat", roc: "RoC Ahmedabad" },
    HP: { state: "Himachal Pradesh", roc: "RoC Himachal Pradesh" },
    HR: { state: "Haryana", roc: "RoC Haryana" },
    JH: { state: "Jharkhand", roc: "RoC Ranchi" },
    JK: { state: "Jammu and Kashmir", roc: "RoC Jammu" },
    KA: { state: "Karnataka", roc: "RoC Bangalore" },
    KL: { state: "Kerala", roc: "RoC Ernakulam" },
    LD: { state: "Lakshadweep", roc: "RoC Ernakulam" },
    LH: { state: "Ladakh", roc: "RoC Jammu / Ladakh" },
    ME: { state: "Maharashtra", roc: "RoC Nagpur (from 16 Feb 2026)" },
    MH: { state: "Maharashtra", roc: "RoC Mumbai-I / legacy Maharashtra" },
    ML: { state: "Meghalaya", roc: "RoC Shillong" },
    MN: { state: "Manipur", roc: "RoC Shillong" },
    MP: { state: "Madhya Pradesh", roc: "RoC Gwalior" },
    MR: { state: "Maharashtra", roc: "RoC Mumbai-II (from 16 Feb 2026)" },
    MZ: { state: "Mizoram", roc: "RoC Shillong" },
    NL: { state: "Nagaland", roc: "RoC Shillong" },
    OD: { state: "Odisha", roc: "RoC Cuttack" },
    OR: { state: "Odisha", roc: "RoC Cuttack (legacy code)" },
    PB: { state: "Punjab", roc: "RoC Chandigarh" },
    PN: { state: "Maharashtra", roc: "RoC Pune" },
    PY: { state: "Puducherry", roc: "RoC Puducherry" },
    RJ: { state: "Rajasthan", roc: "RoC Jaipur" },
    SK: { state: "Sikkim", roc: "RoC Kolkata" },
    TG: { state: "Telangana", roc: "RoC Hyderabad (legacy code)" },
    TN: { state: "Tamil Nadu", roc: "RoC Chennai" },
    TR: { state: "Tripura", roc: "RoC Guwahati / Tripura" },
    TS: { state: "Telangana", roc: "RoC Hyderabad" },
    TZ: { state: "Tamil Nadu", roc: "RoC Coimbatore" },
    UP: { state: "Uttar Pradesh", roc: "RoC Kanpur / Uttar Pradesh-I" },
    UR: { state: "Uttarakhand", roc: "RoC Uttarakhand (legacy code)" },
    UT: { state: "Uttarakhand", roc: "RoC Uttarakhand" },
    UW: { state: "Uttar Pradesh", roc: "RoC Uttar Pradesh-II / Noida (from 16 Feb 2026)" },
    WB: { state: "West Bengal", roc: "RoC Kolkata-I / legacy West Bengal" },
    WR: { state: "West Bengal", roc: "RoC Kolkata-II (from 16 Feb 2026)" },
  });

  /**
   * 3-letter company type codes (CIN positions 13–15).
   * Source: FIU-IND FINGate 2.0 Module Reports User Manual & MCA guides.
   */
  const COMPANY_TYPES = Object.freeze({
    PTC: "Private Limited Company",
    PLC: "Public Limited Company",
    OPC: "One Person Company",
    NPL: "Not-for-Profit Company (Section 8 / former Section 25)",
    GOI: "Government of India Company",
    SGC: "State Government Company",
    FTC: "Subsidiary of a Foreign Company (Private Limited)",
    FLC: "Financial Lease Company (Public Limited)",
    GAP: "General Association (Public)",
    GAT: "General Association (Private)",
    ULL: "Public Company with Unlimited Liability",
    ULT: "Private Company with Unlimited Liability",
  });

  /** Known mistyped state/RoC codes with helpful suggestions. */
  const STATE_SUGGESTIONS = Object.freeze({
    CG: "CT",
  });

  const NOT_APPLICABLE = "Not applicable";

  function formatPositions(start, end) {
    // Convert 0-indexed [start, end) into 1-indexed human-readable text.
    const from = start + 1;
    const to = end;
    return from === to ? `position ${from}` : `positions ${from}–${to}`;
  }

  function makeIssue(start, end, field, message) {
    return {
      start,
      end,
      positions: formatPositions(start, end),
      field,
      message,
    };
  }

  function isDigits(str) {
    return /^[0-9]+$/.test(str);
  }

  function isLetters(str) {
    return /^[A-Z]+$/.test(str);
  }

  /**
   * If a digit-only segment fails because it contains letter "O", suggest
   * replacing "O" with digit "0". Leaves legitimate letter fields alone
   * (e.g., OR, OD, OPC, GOI).
   */
  function getZeroForOSuggestion(segment) {
    if (!segment.includes("O")) {
      return null;
    }
    const replaced = segment.replace(/O/g, "0");
    if (isDigits(replaced)) {
      return replaced;
    }
    return null;
  }

  function appendZeroForOHint(baseMessage, segment) {
    const suggested = getZeroForOSuggestion(segment);
    if (suggested !== null) {
      return `${baseMessage} Did you mean "${suggested}" (digit "0" instead of letter "O")?`;
    }
    if (segment.includes("O")) {
      return `${baseMessage} Contains letter "O" — check if digit "0" was intended.`;
    }
    return baseMessage;
  }

  function isForeignEntityId(value) {
    // Foreign Company Registration Numbers (FCRN) and Foreign LLPINs (FLLPIN)
    // begin with "F" followed by digits (typically 4–6 digits).
    return /^F[0-9]{4,6}$/.test(value);
  }

  function looksLikeLlpin(value) {
    // Matches standard AAA-1234 length/shape, AAA1234 without hyphen,
    // or 8-char strings with a hyphen at position 4.
    if (value.length === 8 && value[3] === "-") {
      return true;
    }
    if (value.length === 7 && /^[A-Z0-9]{7}$/.test(value)) {
      return true;
    }
    return false;
  }

  function parseLlpin(input) {
    const errors = [];
    const warnings = [];
    let formatted = input;

    if (input.length === 7) {
      // Check AAA1234 pattern (missing hyphen after 3rd character).
      const letters = input.slice(0, 3);
      const digits = input.slice(3, 7);

      if (!isLetters(letters)) {
        errors.push(
          makeIssue(
            0,
            3,
            "prefix",
            `Expected 3 letters (A–Z) at positions 1–3, got "${letters}".`
          )
        );
      }
      if (!isDigits(digits)) {
        errors.push(
          makeIssue(
            3,
            7,
            "number",
            appendZeroForOHint(
              `Expected 4 digits (0–9) at positions 4–7, got "${digits}".`,
              digits
            )
          )
        );
      }

      if (errors.length === 0) {
        formatted = `${letters}-${digits}`;
        warnings.push(
          makeIssue(
            3,
            3,
            "separator",
            `Missing hyphen after position 3 — formatted as "${formatted}".`
          )
        );
      }
    } else {
      // Length 8 with "-" at index 3.
      const letters = input.slice(0, 3);
      const digits = input.slice(4, 8);

      if (!isLetters(letters)) {
        errors.push(
          makeIssue(
            0,
            3,
            "prefix",
            `Expected 3 letters (A–Z) at positions 1–3, got "${letters}".`
          )
        );
      }
      if (!isDigits(digits)) {
        errors.push(
          makeIssue(
            4,
            8,
            "number",
            appendZeroForOHint(
              `Expected 4 digits (0–9) at positions 5–8, got "${digits}".`,
              digits
            )
          )
        );
      }
    }

    const valid = errors.length === 0;

    return {
      input,
      formatted: valid ? formatted : input,
      duplicateKey: valid ? formatted : input,
      valid,
      statusMessage: valid
        ? warnings.length > 0
          ? "Format matches known LLPIN pattern (with warning)"
          : "Format matches known LLPIN pattern"
        : "Format does not match known patterns",
      entity: valid ? "LLP" : NOT_APPLICABLE,
      listed: NOT_APPLICABLE,
      state: NOT_APPLICABLE,
      roc: NOT_APPLICABLE,
      year: NOT_APPLICABLE,
      companyType: NOT_APPLICABLE,
      errors,
      warnings,
      duplicateOf: null,
    };
  }

  function parseCin(input, maxYear) {
    const errors = [];
    const warnings = [];

    if (input.length !== 21) {
      errors.push(
        makeIssue(
          0,
          input.length,
          "length",
          `Expected 21 characters for a CIN (or 8 for an LLPIN like AAA-1234), got ${input.length}.`
        )
      );

      return {
        input,
        formatted: input,
        duplicateKey: input,
        valid: false,
        statusMessage: "Format does not match known patterns",
        entity: NOT_APPLICABLE,
        listed: NOT_APPLICABLE,
        state: NOT_APPLICABLE,
        roc: NOT_APPLICABLE,
        year: NOT_APPLICABLE,
        companyType: NOT_APPLICABLE,
        errors,
        warnings,
        duplicateOf: null,
      };
    }

    const listingChar = input.slice(0, 1);
    const nicCode = input.slice(1, 6);
    const stateCode = input.slice(6, 8);
    const yearStr = input.slice(8, 12);
    const typeCode = input.slice(12, 15);
    const serial = input.slice(15, 21);

    // 1. Listing status (position 1)
    let listed = NOT_APPLICABLE;
    if (listingChar === "L") {
      listed = "Listed";
    } else if (listingChar === "U") {
      listed = "Unlisted";
    } else {
      errors.push(
        makeIssue(
          0,
          1,
          "listed",
          `Expected "L" (Listed) or "U" (Unlisted) at position 1, got "${listingChar}".`
        )
      );
    }

    // 2. Industry / NIC code (positions 2–6)
    if (!isDigits(nicCode)) {
      errors.push(
        makeIssue(
          1,
          6,
          "industry",
          appendZeroForOHint(
            `Expected a 5-digit industry (NIC) code at positions 2–6, got "${nicCode}".`,
            nicCode
          )
        )
      );
    }

    // 3. State / RoC jurisdiction code (positions 7–8)
    let state = NOT_APPLICABLE;
    let roc = NOT_APPLICABLE;
    const stateInfo = Object.prototype.hasOwnProperty.call(STATE_CODES, stateCode)
      ? STATE_CODES[stateCode]
      : null;

    if (stateInfo) {
      state = stateInfo.state;
      roc = stateInfo.roc;
    } else if (Object.prototype.hasOwnProperty.call(STATE_SUGGESTIONS, stateCode)) {
      const suggestion = STATE_SUGGESTIONS[stateCode];
      errors.push(
        makeIssue(
          6,
          8,
          "state",
          `Unrecognised state/RoC code "${stateCode}" at positions 7–8. Did you mean "${suggestion}"?`
        )
      );
    } else {
      errors.push(
        makeIssue(
          6,
          8,
          "state",
          `Unrecognised state/RoC code "${stateCode}" at positions 7–8.`
        )
      );
    }

    // 4. Year of incorporation (positions 9–12)
    let year = NOT_APPLICABLE;
    if (!isDigits(yearStr)) {
      const suggestedYear = getZeroForOSuggestion(yearStr);
      let yearMsg = `Expected a 4-digit year of incorporation at positions 9–12, got "${yearStr}".`;
      if (suggestedYear !== null) {
        const numericSuggested = Number(suggestedYear);
        if (numericSuggested >= MIN_INCORPORATION_YEAR && numericSuggested <= maxYear) {
          yearMsg += ` Did you mean "${suggestedYear}" (digit "0" instead of letter "O")?`;
        } else {
          yearMsg += ` Contains letter "O" instead of digit "0" ("${suggestedYear}" is also outside ${MIN_INCORPORATION_YEAR}–${maxYear}).`;
        }
      } else if (yearStr.includes("O")) {
        yearMsg += ` Contains letter "O" — check if digit "0" was intended.`;
      }
      errors.push(makeIssue(8, 12, "year", yearMsg));
    } else {
      const numericYear = Number(yearStr);
      if (numericYear < MIN_INCORPORATION_YEAR || numericYear > maxYear) {
        errors.push(
          makeIssue(
            8,
            12,
            "year",
            `Incorporation year "${yearStr}" at positions 9–12 is outside the expected range ${MIN_INCORPORATION_YEAR}–${maxYear}.`
          )
        );
      } else {
        year = numericYear;
      }
    }

    // 5. Company type (positions 13–15)
    let companyType = NOT_APPLICABLE;
    const typeInfo = Object.prototype.hasOwnProperty.call(COMPANY_TYPES, typeCode)
      ? COMPANY_TYPES[typeCode]
      : null;

    if (typeInfo) {
      companyType = typeInfo;
    } else {
      errors.push(
        makeIssue(
          12,
          15,
          "companyType",
          `Unrecognised company type code "${typeCode}" at positions 13–15.`
        )
      );
    }

    // 6. Registration serial number (positions 16–21)
    if (!isDigits(serial)) {
      errors.push(
        makeIssue(
          15,
          21,
          "serial",
          appendZeroForOHint(
            `Expected a 6-digit registration number at positions 16–21, got "${serial}".`,
            serial
          )
        )
      );
    }

    // Cross-field warnings (only when the individual fields matched)
    if (listingChar === "L" && (typeCode === "PTC" || typeCode === "OPC")) {
      warnings.push(
        makeIssue(
          0,
          1,
          "listed",
          `Listed status "L" at position 1 is unusual with company type "${typeCode}" (${typeInfo}). Double-check the first character.`
        )
      );
    }

    const valid = errors.length === 0;

    return {
      input,
      formatted: input,
      duplicateKey: input,
      valid,
      statusMessage: valid
        ? warnings.length > 0
          ? "Format matches known CIN pattern (with warning)"
          : "Format matches known CIN pattern"
        : "Format does not match known patterns",
      entity: valid ? "Company" : NOT_APPLICABLE,
      listed,
      state,
      roc,
      year,
      companyType,
      errors,
      warnings,
      duplicateOf: null,
    };
  }

  /**
   * Parse and check a single CIN or LLPIN string.
   *
   * @param {string} raw
   * @param {{ currentYear?: number }} [options]
   */
  function parseLine(raw, options) {
    const opts = options || {};
    const maxYear =
      typeof opts.currentYear === "number"
        ? opts.currentYear
        : new Date().getFullYear();

    const input = String(raw == null ? "" : raw)
      .trim()
      .toUpperCase();

    if (input === "") {
      return null;
    }

    if (isForeignEntityId(input)) {
      return {
        input,
        formatted: input,
        duplicateKey: input,
        valid: false,
        statusMessage: "Format does not match known patterns",
        entity: NOT_APPLICABLE,
        listed: NOT_APPLICABLE,
        state: NOT_APPLICABLE,
        roc: NOT_APPLICABLE,
        year: NOT_APPLICABLE,
        companyType: NOT_APPLICABLE,
        errors: [
          makeIssue(
            0,
            input.length,
            "foreignId",
            "Looks like a Foreign Company or Foreign LLP ID (FCRN/FLLPIN), which this checker does not validate."
          ),
        ],
        warnings: [],
        duplicateOf: null,
      };
    }

    if (looksLikeLlpin(input)) {
      return parseLlpin(input);
    }

    return parseCin(input, maxYear);
  }

  /**
   * Parse a multi-line string of CINs and LLPINs (one per line).
   * Blank lines are skipped. Line numbers are 1-based matching the input text.
   * Duplicates are still validated and tagged with `duplicateOf: <firstLineNumber>`.
   *
   * @param {string} text
   * @param {{ currentYear?: number }} [options]
   */
  function parseList(text, options) {
    const lines = String(text == null ? "" : text).split(/\r?\n/);
    const seen = new Map();
    const results = [];

    let validCount = 0;
    let invalidCount = 0;
    let warningCount = 0;
    let duplicateCount = 0;
    let companyCount = 0;
    let llpCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const lineNumber = i + 1;
      const parsed = parseLine(lines[i], options);
      if (parsed === null) {
        continue;
      }

      parsed.lineNumber = lineNumber;

      if (seen.has(parsed.duplicateKey)) {
        parsed.duplicateOf = seen.get(parsed.duplicateKey);
        duplicateCount++;
      } else {
        seen.set(parsed.duplicateKey, lineNumber);
      }

      if (parsed.valid) {
        validCount++;
        if (parsed.entity === "Company") companyCount++;
        if (parsed.entity === "LLP") llpCount++;
      } else {
        invalidCount++;
      }

      if (parsed.warnings.length > 0) {
        warningCount++;
      }

      results.push(parsed);
    }

    return {
      results,
      summary: {
        total: results.length,
        valid: validCount,
        invalid: invalidCount,
        warnings: warningCount,
        duplicates: duplicateCount,
        companies: companyCount,
        llps: llpCount,
      },
      disclaimer: FORMAT_DISCLAIMER,
    };
  }

  return {
    parseLine,
    parseList,
    STATE_CODES,
    COMPANY_TYPES,
    MIN_INCORPORATION_YEAR,
    FORMAT_DISCLAIMER,
  };
});
