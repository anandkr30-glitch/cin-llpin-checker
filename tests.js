/**
 * Standalone tests for parser.js using Node's built-in assert module.
 * Run with: node tests.js
 */
"use strict";

const assert = require("assert");
const {
  parseLine,
  parseList,
  STATE_CODES,
  COMPANY_TYPES,
  FORMAT_DISCLAIMER,
} = require("./parser.js");

const OPTS = { currentYear: 2026 };
let passed = 0;

function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
}

// --- Real-world CINs including TZ, PN, and the 5 new Feb 2026 RoC codes ---

test("accepts real TZ (Coimbatore) CIN L17111TZ1994PLC004797", () => {
  const res = parseLine("L17111TZ1994PLC004797", OPTS);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.entity, "Company");
  assert.strictEqual(res.listed, "Listed");
  assert.strictEqual(res.state, "Tamil Nadu");
  assert.strictEqual(res.roc, "RoC Coimbatore");
  assert.strictEqual(res.year, 1994);
  assert.strictEqual(res.companyType, "Public Limited Company");
  assert.strictEqual(res.errors.length, 0);
  assert.strictEqual(res.warnings.length, 0);
});

test("accepts real CINs for Reliance and FileSure", () => {
  const reliance = parseLine("L17110MH1973PLC019786", OPTS);
  assert.strictEqual(reliance.valid, true);
  assert.strictEqual(reliance.state, "Maharashtra");
  assert.strictEqual(reliance.listed, "Listed");
  assert.strictEqual(reliance.year, 1973);

  const filesure = parseLine("U62013MH2023PTC411571", OPTS);
  assert.strictEqual(filesure.valid, true);
  assert.strictEqual(filesure.state, "Maharashtra");
  assert.strictEqual(filesure.listed, "Unlisted");
  assert.strictEqual(filesure.year, 2023);
  assert.strictEqual(filesure.companyType, "Private Limited Company");
});

test("accepts real CINs for PN and all 5 Feb 2026 RoC codes (DC, ME, MR, UW, WR)", () => {
  const cases = [
    ["U67190PN2021PTC206097", "Maharashtra", "RoC Pune", 2021],
    ["U63999DC2026PTC471952", "Delhi", "RoC Delhi-II (from 16 Feb 2026)", 2026],
    ["U88900ME2026NPL476174", "Maharashtra", "RoC Nagpur (from 16 Feb 2026)", 2026],
    ["U20299MR2026PTC477180", "Maharashtra", "RoC Mumbai-II (from 16 Feb 2026)", 2026],
    [
      "U62013UW2026PTC262670",
      "Uttar Pradesh",
      "RoC Uttar Pradesh-II / Noida (from 16 Feb 2026)",
      2026,
    ],
    ["U47912WR2026PTC298415", "West Bengal", "RoC Kolkata-II (from 16 Feb 2026)", 2026],
  ];

  for (const [cin, expectedState, expectedRoc, expectedYear] of cases) {
    const res = parseLine(cin, OPTS);
    assert.strictEqual(res.valid, true, `Expected valid for ${cin}`);
    assert.strictEqual(res.state, expectedState, `Wrong state for ${cin}`);
    assert.strictEqual(res.roc, expectedRoc, `Wrong RoC for ${cin}`);
    assert.strictEqual(res.year, expectedYear, `Wrong year for ${cin}`);
  }
});

test("accepts all 47 verified state/RoC codes including legacy pairs", () => {
  const codes = Object.keys(STATE_CODES);
  assert.strictEqual(codes.length, 47);

  for (const code of codes) {
    const cin = `U74999${code}2020PTC123456`;
    const res = parseLine(cin, OPTS);
    assert.strictEqual(res.valid, true, `Code ${code} should be valid`);
    assert.strictEqual(res.state, STATE_CODES[code].state);
  }

  // Legacy / current pairs both accepted
  assert.strictEqual(parseLine("U74900TG2014PTC093984", OPTS).state, "Telangana");
  assert.strictEqual(parseLine("U46630TS2026PTC228010", OPTS).state, "Telangana");
  assert.strictEqual(parseLine("U74999OR2012PTC015799", OPTS).state, "Odisha");
  assert.strictEqual(parseLine("U46596OD2026PTC056691", OPTS).state, "Odisha");
  assert.strictEqual(parseLine("U24112UR1969PTC003266", OPTS).state, "Uttarakhand");
  assert.strictEqual(parseLine("U46304UT2026PTC020950", OPTS).state, "Uttarakhand");
  // Merged UT codes both accepted
  assert.strictEqual(parseLine("U22201DD2026PTC010112", OPTS).state, "Daman and Diu");
  assert.strictEqual(parseLine("U85410DN2026NPL005883", OPTS).state, "Dadra and Nagar Haveli");
  assert.strictEqual(parseLine("U52100LH2020PTC011254", OPTS).state, "Ladakh");
  assert.strictEqual(parseLine("U85300LD2020NPL024320", OPTS).state, "Lakshadweep");
});

test("rejects CG and suggests CT", () => {
  const res = parseLine("U71200CG2026PTC021728", OPTS);
  assert.strictEqual(res.valid, false);
  assert.strictEqual(res.errors.length, 1);
  assert.strictEqual(res.errors[0].start, 6);
  assert.strictEqual(res.errors[0].end, 8);
  assert.strictEqual(res.errors[0].positions, "positions 7–8");
  assert.match(res.errors[0].message, /CT/);
});

test("accepts all 12 company type codes", () => {
  const codes = Object.keys(COMPANY_TYPES);
  assert.strictEqual(codes.length, 12);

  for (const typeCode of codes) {
    const res = parseLine(`U74999MH2020${typeCode}123456`, OPTS);
    assert.strictEqual(res.valid, true, `Type ${typeCode} should be valid`);
    assert.strictEqual(res.companyType, COMPANY_TYPES[typeCode]);
  }
});

test("warns on L with PTC or OPC but keeps format valid", () => {
  const lPtc = parseLine("L62013MH2023PTC411571", OPTS);
  assert.strictEqual(lPtc.valid, true);
  assert.strictEqual(lPtc.listed, "Listed");
  assert.strictEqual(lPtc.warnings.length, 1);
  assert.strictEqual(lPtc.warnings[0].positions, "position 1");
  assert.match(lPtc.warnings[0].message, /PTC/);

  const lOpc = parseLine("L73100KA2026OPC233528", OPTS);
  assert.strictEqual(lOpc.valid, true);
  assert.strictEqual(lOpc.warnings.length, 1);
  assert.match(lOpc.warnings[0].message, /OPC/);
});

// --- LLPIN tests ---

test("accepts standard LLPIN AAA-1234 with Not applicable fields", () => {
  const res = parseLine("  aaa-1234  ", OPTS);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.formatted, "AAA-1234");
  assert.strictEqual(res.entity, "LLP");
  assert.strictEqual(res.listed, "Not applicable");
  assert.strictEqual(res.state, "Not applicable");
  assert.strictEqual(res.year, "Not applicable");
  assert.strictEqual(res.companyType, "Not applicable");
  assert.strictEqual(res.errors.length, 0);
  assert.strictEqual(res.warnings.length, 0);
});

test("accepts AAA1234 with a warning and formats as AAA-1234", () => {
  const res = parseLine("abc9876", OPTS);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.formatted, "ABC-9876");
  assert.strictEqual(res.entity, "LLP");
  assert.strictEqual(res.warnings.length, 1);
  assert.match(res.warnings[0].message, /ABC-9876/);
});

test("rejects malformed LLPINs with exact character positions", () => {
  const badPrefix = parseLine("A1A-1234", OPTS);
  assert.strictEqual(badPrefix.valid, false);
  assert.strictEqual(badPrefix.errors[0].start, 0);
  assert.strictEqual(badPrefix.errors[0].end, 3);

  const badDigits = parseLine("AAA-12A4", OPTS);
  assert.strictEqual(badDigits.valid, false);
  assert.strictEqual(badDigits.errors[0].start, 4);
  assert.strictEqual(badDigits.errors[0].end, 8);
});

// --- Foreign IDs & error handling ---

test("flags F... foreign entity IDs as unsupported", () => {
  const res = parseLine("F01234", OPTS);
  assert.strictEqual(res.valid, false);
  assert.strictEqual(res.errors.length, 1);
  assert.match(res.errors[0].message, /Foreign/i);
});

test("reports all invalid CIN segments at once with exact positions", () => {
  const res = parseLine("X17A10ZZ2099XYZ01978A", OPTS);
  assert.strictEqual(res.valid, false);
  assert.strictEqual(res.errors.length, 6);
  assert.deepStrictEqual(
    res.errors.map((e) => [e.start, e.end, e.field]),
    [
      [0, 1, "listed"],
      [1, 6, "industry"],
      [6, 8, "state"],
      [8, 12, "year"],
      [12, 15, "companyType"],
      [15, 21, "serial"],
    ]
  );
});

test("enforces incorporation year boundaries (1850 to currentYear)", () => {
  assert.strictEqual(parseLine("L99999MH1850PLC000001", OPTS).valid, true);
  assert.strictEqual(parseLine("L99999MH2026PLC000001", OPTS).valid, true);
  assert.strictEqual(parseLine("L99999MH1849PLC000001", OPTS).valid, false);
  assert.strictEqual(parseLine("L99999MH2027PLC000001", OPTS).valid, false);
});

test("reports length mismatch cleanly", () => {
  const res = parseLine("U62013MH2023PTC", OPTS);
  assert.strictEqual(res.valid, false);
  assert.strictEqual(res.errors.length, 1);
  assert.strictEqual(res.errors[0].field, "length");
  assert.match(res.errors[0].message, /21/);
});

// --- List parsing, blank lines, duplicates, wording & 1,000-line scale ---

test("tracks duplicates across case, whitespace, and missing hyphen", () => {
  const text = [
    "L17111TZ1994PLC004797",
    "",
    "aaa-1234",
    "  l17111tz1994plc004797  ",
    "AAA1234",
    "U71200CG2026PTC021728",
    "U71200CG2026PTC021728",
  ].join("\n");

  const out = parseList(text, OPTS);
  assert.strictEqual(out.summary.total, 6);
  assert.strictEqual(out.summary.valid, 4);
  assert.strictEqual(out.summary.invalid, 2);
  assert.strictEqual(out.summary.duplicates, 3);
  assert.strictEqual(out.summary.companies, 2);
  assert.strictEqual(out.summary.llps, 2);
  assert.strictEqual(out.summary.warnings, 1);

  assert.strictEqual(out.results[0].lineNumber, 1);
  assert.strictEqual(out.results[0].duplicateOf, null);
  assert.strictEqual(out.results[2].lineNumber, 4);
  assert.strictEqual(out.results[2].duplicateOf, 1);
  assert.strictEqual(out.results[3].lineNumber, 5);
  assert.strictEqual(out.results[3].duplicateOf, 3);
  assert.strictEqual(out.results[3].formatted, "AAA-1234");
  assert.strictEqual(out.results[5].lineNumber, 7);
  assert.strictEqual(out.results[5].duplicateOf, 6);
});

test("uses pattern-matching wording rather than claiming valid under MCA rules", () => {
  const validCin = parseLine("L17111TZ1994PLC004797", OPTS);
  const validLlp = parseLine("AAA-1234", OPTS);
  assert.doesNotMatch(validCin.statusMessage, /valid under mca/i);
  assert.doesNotMatch(validLlp.statusMessage, /valid under mca/i);
  assert.match(validCin.statusMessage, /matches known/i);
  assert.match(validLlp.statusMessage, /matches known/i);
  assert.match(FORMAT_DISCLAIMER, /does not prove/i);
});

test("handles letter O instead of digit 0 inside CIN digit fields with fix suggestions", () => {
  const res = parseLine("L1711OMH2O23PLCO19786", OPTS);
  assert.strictEqual(res.valid, false);
  assert.strictEqual(res.errors.length, 3);

  assert.strictEqual(res.errors[0].field, "industry");
  assert.strictEqual(res.errors[0].positions, "positions 2–6");
  assert.match(res.errors[0].message, /Did you mean "17110"/);

  assert.strictEqual(res.errors[1].field, "year");
  assert.strictEqual(res.errors[1].positions, "positions 9–12");
  assert.match(res.errors[1].message, /Did you mean "2023"/);

  assert.strictEqual(res.errors[2].field, "serial");
  assert.strictEqual(res.errors[2].positions, "positions 16–21");
  assert.match(res.errors[2].message, /Did you mean "019786"/);

  // Legitimate letter O in state/companyType codes must remain valid
  assert.strictEqual(parseLine("U74999OR2012OPC015799", OPTS).valid, true);
  assert.strictEqual(parseLine("U46596OD2026GOI056691", OPTS).valid, true);

  // Also test O instead of 0 inside LLPIN digits
  const llp = parseLine("AAA-1O34", OPTS);
  assert.strictEqual(llp.valid, false);
  assert.strictEqual(llp.errors[0].field, "number");
  assert.match(llp.errors[0].message, /Did you mean "1034"/);

  console.log("  INPUT:    L1711OMH2O23PLCO19786");
  console.log('  EXPECTED: invalid, 3 errors suggesting "17110", "2023", and "019786"');
  console.log(
    "  ACTUAL:  ",
    JSON.stringify({
      valid: res.valid,
      errors: res.errors.map((e) => ({
        positions: e.positions,
        field: e.field,
        message: e.message,
      })),
    })
  );
});

test("rejects a random 50-character string with length error", () => {
  const input50 = "A1B2C3D4E5F6G7H8I9J0K1L2M3N4O5P6Q7R8S9T0U1V2W3X4Y5";
  assert.strictEqual(input50.length, 50);

  const res = parseLine(input50, OPTS);
  assert.strictEqual(res.valid, false);
  assert.strictEqual(res.errors.length, 1);
  assert.strictEqual(res.errors[0].field, "length");
  assert.strictEqual(res.errors[0].start, 0);
  assert.strictEqual(res.errors[0].end, 50);
  assert.strictEqual(res.errors[0].positions, "positions 1–50");
  assert.match(res.errors[0].message, /got 50/);

  console.log(`  INPUT:    ${input50} (length ${input50.length})`);
  console.log("  EXPECTED: invalid, 1 length error covering positions 1–50 mentioning got 50");
  console.log(
    "  ACTUAL:  ",
    JSON.stringify({
      valid: res.valid,
      errors: res.errors.map((e) => ({
        positions: e.positions,
        field: e.field,
        message: e.message,
      })),
    })
  );
});

test("handles an empty paste cleanly", () => {
  const out = parseList("", OPTS);
  assert.strictEqual(out.results.length, 0);
  assert.deepStrictEqual(out.summary, {
    total: 0,
    valid: 0,
    invalid: 0,
    warnings: 0,
    duplicates: 0,
    companies: 0,
    llps: 0,
  });

  console.log('  INPUT:    ""');
  console.log("  EXPECTED: 0 results, all summary counts 0");
  console.log("  ACTUAL:  ", JSON.stringify({ resultsLength: out.results.length, summary: out.summary }));
});

test("skips blank and tab-only lines and trims tabs around identifiers", () => {
  const input = [
    "",
    "\t   \t",
    "\tL17111TZ1994PLC004797\t",
    "   ",
    "\t\tAAA-1234   ",
    "\t",
  ].join("\r\n");

  const out = parseList(input, OPTS);
  assert.strictEqual(out.summary.total, 2);
  assert.strictEqual(out.summary.valid, 2);
  assert.strictEqual(out.summary.invalid, 0);
  assert.strictEqual(out.results[0].lineNumber, 3);
  assert.strictEqual(out.results[0].input, "L17111TZ1994PLC004797");
  assert.strictEqual(out.results[1].lineNumber, 5);
  assert.strictEqual(out.results[1].input, "AAA-1234");

  console.log("  INPUT:   ", JSON.stringify(input));
  console.log("  EXPECTED: 2 valid results at lineNumbers 3 and 5 with tabs trimmed");
  console.log(
    "  ACTUAL:  ",
    JSON.stringify({
      summary: out.summary,
      items: out.results.map((r) => ({ lineNumber: r.lineNumber, input: r.input, valid: r.valid })),
    })
  );
});

test("rejects year 0000 and next year (2027) with exact positions", () => {
  const yearZero = parseLine("U62013MH0000PTC411571", OPTS);
  assert.strictEqual(yearZero.valid, false);
  assert.strictEqual(yearZero.errors.length, 1);
  assert.strictEqual(yearZero.errors[0].field, "year");
  assert.strictEqual(yearZero.errors[0].positions, "positions 9–12");
  assert.match(yearZero.errors[0].message, /0000/);

  const nextYear = parseLine("U62013MH2027PTC411571", OPTS);
  assert.strictEqual(nextYear.valid, false);
  assert.strictEqual(nextYear.errors.length, 1);
  assert.strictEqual(nextYear.errors[0].field, "year");
  assert.strictEqual(nextYear.errors[0].positions, "positions 9–12");
  assert.match(nextYear.errors[0].message, /2027/);

  console.log("  INPUT:    U62013MH0000PTC411571");
  console.log("  EXPECTED: invalid, 1 year error at positions 9–12 outside 1850–2026");
  console.log("  ACTUAL:  ", JSON.stringify({ valid: yearZero.valid, errors: yearZero.errors }));

  console.log("  INPUT:    U62013MH2027PTC411571");
  console.log("  EXPECTED: invalid, 1 year error at positions 9–12 outside 1850–2026");
  console.log("  ACTUAL:  ", JSON.stringify({ valid: nextYear.valid, errors: nextYear.errors }));
});

test("handles 1,000 lines quickly", () => {
  const lines = [];
  for (let i = 0; i < 1000; i++) {
    const serial = String(i).padStart(6, "0");
    lines.push(i % 5 === 0 ? `AAA-${String(i).padStart(4, "0")}` : `U62013MH2023PTC${serial}`);
  }
  const start = Date.now();
  const out = parseList(lines.join("\n"), OPTS);
  const elapsed = Date.now() - start;

  assert.strictEqual(out.summary.total, 1000);
  assert.strictEqual(out.summary.valid, 1000);
  assert.strictEqual(out.summary.companies, 800);
  assert.strictEqual(out.summary.llps, 200);
  console.log(`INFO  Parsed 1,000 lines in ${elapsed} ms`);
});

console.log(`\n${passed} tests passed.`);
