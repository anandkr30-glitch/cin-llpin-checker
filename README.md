# CIN & LLPIN Checker

A lightweight, client-side format checker for Indian Corporate Identification Numbers (**CIN**, 21 characters) and Limited Liability Partnership Identification Numbers (**LLPIN**, `AAA-1234`).

> **Important:** Matching these patterns only checks **format**. It does **not** prove that a company or LLP exists, is active, or is registered with the Ministry of Corporate Affairs (MCA).

## Project Structure

- `index.html` — semantic page shell, interactive CIN anatomy strip, empty state, summary counts, filter tabs, and results table/cards.
- `styles.css` — editorial light palette (`#F8F7F4` background, `#4A2E5C` accent, `#1B5E43` valid, `#9E2A2B` invalid), responsive stacked cards on phone (360px safe), table on laptop, non-colour error cues, and `prefers-reduced-motion` support.
- `app.js` — DOM wiring using `textContent` only (never `innerHTML`), batched rendering (100 rows at a time for 1,000+ lines), CSV/TSV export with proper escaping and spreadsheet formula-injection protection.
- `parser.js` — pure parsing and format-checking module (zero DOM code; works in both browser via `window.IdChecker` and Node.js via `module.exports`).
- `tests.js` — standalone Node test suite using the built-in `assert` module (no packages).

## Deployment

Pure static files with no build step, backend, or npm packages. Deploy directly to **GitHub Pages** or **Vercel** (framework preset: *Other*, output directory: `.`).

## Running Tests

```bash
node tests.js
```

No `npm install` or build step required.

## Format Rules

### CIN (21 characters)

`[Listing: 1][NIC Industry: 5][State/RoC: 2][Year: 4][Company Type: 3][RoC Serial: 6]`

Example: `L17110MH1973PLC019786`

| Positions (1-indexed) | Field | Rule |
| :--- | :--- | :--- |
| `1` | Listing status | `L` (Listed) or `U` (Unlisted). `L` paired with `PTC` or `OPC` is accepted with a warning. |
| `2–6` | Industry code (NIC) | 5 ASCII digits (`0–9`). Not validated against a single NIC list because legacy codes were frozen under NIC-1987 / 1998 / 2004 / 2008. Suggests `0` if letter `O` is used. |
| `7–8` | State / RoC code | 47 verified codes listed below. `CG` is rejected and suggests `CT`. |
| `9–12` | Year of incorporation | 4 digits from `1850` (Joint Stock Companies Act, 1850) through the current calendar year. Suggests `0` if letter `O` is used. |
| `13–15` | Company type | 12 codes listed below. |
| `16–21` | Registration serial no. | 6 ASCII digits (`0–9`). Suggests `0` if letter `O` is used. |

### LLPIN (`AAA-1234`)

- Standard format: 3 letters (`A–Z`), hyphen (`-`), 4 digits (`0–9`).
- Without hyphen (`AAA1234`): accepted with a warning and formatted as `AAA-1234`.
- Letter `O` in the digit segment suggests digit `0`.
- Listing status, state/RoC, year of incorporation, and company type are reported as `Not applicable` because LLPINs do not encode those fields.

### Other Rules

- **Foreign entity IDs** (`F` followed by 4–6 digits, i.e., FCRN / FLLPIN): marked invalid with a note that this checker does not validate foreign entity IDs.
- **Duplicates**: still validated and marked with `duplicateOf` pointing to the 1-based line number of the first occurrence (matching after trimming, uppercasing, and normalizing `AAA1234` → `AAA-1234`).
- **Blank / tab-only lines**: skipped cleanly; remaining items retain their 1-based line numbers from the pasted input.

## Company Type Codes (Positions 13–15)

Source: [FIU-IND FINGate 2.0 Module Reports User Manual (PDF)](https://fiuindia.gov.in/pdfs/quicklinks/User_Manual_Reports_FINGate_Portal.pdf)

| Code | Meaning |
| :--- | :--- |
| `PTC` | Private Limited Company |
| `PLC` | Public Limited Company |
| `OPC` | One Person Company |
| `NPL` | Not-for-Profit Company (Section 8 / former Section 25) |
| `GOI` | Government of India Company |
| `SGC` | State Government Company |
| `FTC` | Subsidiary of a Foreign Company (Private Limited) |
| `FLC` | Financial Lease Company (Public Limited) |
| `GAP` | General Association (Public) |
| `GAT` | General Association (Private) |
| `ULL` | Public Company with Unlimited Liability |
| `ULT` | Private Company with Unlimited Liability |

## Verified State / UT / RoC Codes (47)

Includes the 5 new RoC codes effective **16 February 2026** (`DC`, `ME`, `MR`, `UW`, `WR` — MCA notification S.O. 4850(E), effective date amended via S.O. 6112(E) / S.O. 6115(E)), sub-jurisdiction codes (`PN`, `TZ`), legacy/current pairs (`OR`/`OD`, `TG`/`TS`, `UR`/`UT`), and both merged UT codes (`DD`, `DN`).

Direct links below were resolved via HTTP 302 `Location` headers from search results (destination pages were not fetched/scraped, so links pointing to RoC/state/search listings are labeled accordingly).

| Code | State / UT | RoC Office / Notes | Sample Verified CIN | Direct Source Link |
| :--- | :--- | :--- | :--- | :--- |
| `AN` | Andaman and Nicobar Islands | RoC Andaman | `U41001AN2026PTC006265` | https://www.falconebiz.com/company/companies_roc_wise/RoC_Andaman.html *(listing page)* |
| `AP` | Andhra Pradesh | RoC Vijayawada | `U70100AP2017SGC107091` | https://www.zaubacorp.com/AMARAVATI-SMART-AND-SUSTAINABLE-CITY-CORPORATION-LIMITED-U70100AP2017SGC107091 |
| `AR` | Arunachal Pradesh | RoC Shillong | `U46209AR2026PTC014497` | https://www.falconebiz.com/company/companies_state_wise/Arunachal_Pradesh.html *(listing page)* |
| `AS` | Assam | RoC Guwahati | `U45309AS2016SGC017403` | https://www.tofler.in/guwahati-smart-city-limited/company/U45309AS2016SGC017403 |
| `BR` | Bihar | RoC Patna | `U62011BR2026PTC086503` | https://www.falconebiz.com/company/INEXACORE-PRIVATE-LIMITED-U62011BR2026PTC086503 |
| `CH` | Chandigarh | RoC Chandigarh | `U34300CH1996PTC017873` | https://www.zaubacorp.com/SIMLA-AUTOMOBILES-PRIVATE-LIMITED-U34300CH1996PTC017873 |
| `CT` | Chhattisgarh | RoC Chhattisgarh | `U71200CT2026PTC021728` | https://www.falconebiz.com/company/companies_roc_wise/RoC_Chhattisgarh.html *(listing page)* |
| `DC` | Delhi | RoC Delhi-II (from 16 Feb 2026) | `U96906DC2026PTC477484` | https://www.falconebiz.com/company/ASTROKALASH-PRIVATE-LIMITED-U96906DC2026PTC477484 |
| `DD` | Daman and Diu | RoC Ahmedabad | `U22201DD2026PTC010112` | https://www.zaubacorp.com/companies-list/state-DAMAN%20AND%20DIU/listed-Unlisted/paidupcapital-C-company.html *(listing page)* |
| `DL` | Delhi | RoC Delhi-I / legacy Delhi | `U74900DL2015PTC286208` | https://www.zaubacorp.com/companies-ZOMATO *(listing page)* |
| `DN` | Dadra and Nagar Haveli | RoC Ahmedabad | `U85410DN2026NPL005883` | https://www.falconebiz.com/company/PITTU-ASSOCIATION-OF-DADRA-AND-NAGAR-HAVELI-AND-DAMAN-AND-DIU-U85410DN2026NPL005883 |
| `GA` | Goa | RoC Goa | `L23109GA1967PLC000076` | https://www.goacarbon.com/ *(company website)* |
| `GJ` | Gujarat | RoC Ahmedabad | `U24205GJ2026PTC187830` | https://www.falconebiz.com/company/AURIX-REFINERY-PRIVATE-LIMITED-U24205GJ2026PTC187830 |
| `HP` | Himachal Pradesh | RoC Himachal Pradesh | `U61201HP2012PTC000303` | https://www.zaubacorp.com/SHIMLA-BROADBAND-PRIVATE-LIMITED-U61201HP2012PTC000303 |
| `HR` | Haryana | RoC Haryana (split Feb 2026; kept `HR`) | `U86100HR2026PTC154223` | https://www.falconebiz.com/company/companies_roc_wise/RoC_Haryana.html *(listing page)* |
| `JH` | Jharkhand | RoC Ranchi | `U86900JH2026PTC028805` | https://www.falconebiz.com/company/ROBHA-ENTERPRISES-PRIVATE-LIMITED-U86900JH2026PTC028805 |
| `JK` | Jammu and Kashmir | RoC Jammu | `L65110JK1938SGC000048` | https://www.zaubacorp.com/JAMMU-AND-KASHMIR-BANK-LIMITED-L65110JK1938SGC000048 |
| `KA` | Karnataka | RoC Bangalore | `L85110KA1981PLC013115` | https://www.zaubacorp.com/INFOSYS-LIMITED-L85110KA1981PLC013115 |
| `KL` | Kerala | RoC Ernakulam | `U28195KL2026PLC109108` | https://www.falconebiz.com/company/CARBON-CROWD-LIMITED-U28195KL2026PLC109108 |
| `LD` | Lakshadweep | RoC Ernakulam | `U85300LD2020NPL024320` | https://www.falconebiz.com/company/682553.html |
| `LH` | Ladakh | RoC Jammu / Ladakh | `U52100LH2020PTC011254` | https://www.falconebiz.com/company/LADAKH-BASKET-PRIVATE-LIMITED-U52100LH2020PTC011254 |
| `ME` | Maharashtra | RoC Nagpur (from 16 Feb 2026) | `U88900ME2026NPL476174` | https://www.falconebiz.com/company/BHALAI-FOUNDATION-U88900ME2026NPL476174 |
| `MH` | Maharashtra | RoC Mumbai-I / legacy Maharashtra | `U62013MH2023PTC411571` | https://api.filesure.in/contact.html *(company website)* |
| `ML` | Meghalaya | RoC Shillong | `U22121ML2002PTC006922` | https://www.zaubacorp.com/SHILLONG-TIMES-PRIVATE-LIMITED-U22121ML2002PTC006922 |
| `MN` | Manipur | RoC Shillong | `U45309MN2016SGC013502` | https://www.zaubacorp.com/IMPHAL-SMART-CITY-LIMITED-U45309MN2016SGC013502 |
| `MP` | Madhya Pradesh | RoC Gwalior | `U46201MP2026PTC089022` | https://www.falconebiz.com/company/companies_roc_wise/RoC_Gwalior.html *(listing page)* |
| `MR` | Maharashtra | RoC Mumbai-II (from 16 Feb 2026) | `U20299MR2026PTC477180` | https://www.zaubacorp.com/SOLVION-PERFORMANCE-CHEMICALS-PRIVATE-LIMITED-U20299MR2026PTC477180 |
| `MZ` | Mizoram | RoC Shillong | `U86909MZ2026NPL013864` | https://www.falconebiz.com/company/companies_state_wise/Mizoram.html *(listing page)* |
| `NL` | Nagaland | RoC Shillong | `U93090NL2017SGC013423` | https://www.zaubacorp.com/KOHIMA-SMART-CITY-DEVELOPMENT-LIMITED-U93090NL2017SGC013423 |
| `OD` | Odisha | RoC Cuttack | `U46596OD2026PTC056691` | https://www.falconebiz.com/company/companies_roc_wise/RoC_Cuttack.html *(listing page)* |
| `OR` | Odisha | RoC Cuttack (legacy code) | `U74999OR2012PTC015799` | https://www.zaubacorp.com/companies-ODISHA *(listing page)* |
| `PB` | Punjab | RoC Chandigarh | `U74999PB2016SGC045254` | https://www.zaubacorp.com/LUDHIANA-SMART-CITY-LIMITED-U74999PB2016SGC045254 |
| `PN` | Maharashtra | RoC Pune | `U67190PN2021PTC206097` | https://www.zaubacorp.com/company/UTKARSH-CAPITAL-PRIVATE-LIMITED/U67190PN2021PTC206097 |
| `PY` | Puducherry | RoC Puducherry | `U29101PY2026PTC009904` | https://www.falconebiz.com/company/companies_roc_wise/RoC_Pondicherry.html *(listing page)* |
| `RJ` | Rajasthan | RoC Jaipur | `U23952RJ2026PTC120700` | https://www.falconebiz.com/company/ARAD-PRIVATE-LIMITED-U23952RJ2026PTC120700 |
| `SK` | Sikkim | RoC Kolkata | `U63030SK2016PTC013231` | https://www.zaubacorp.com/companies-list/nic-6303/state-SIKKIM/companytype-PTC/listed-Unlisted/age-E/paidupcapital-A-company.html *(listing page)* |
| `TG` | Telangana | RoC Hyderabad (legacy code) | `U74900TG2014PTC093984` | https://www.zaubacorp.com/companies-TE-201 *(listing page)* |
| `TN` | Tamil Nadu | RoC Chennai | `L85110TN1979PLC008035` | https://www.zaubacorp.com/APOLLO-HOSPITALS-ENTERPRISE-LIMITED-L85110TN1979PLC008035 |
| `TR` | Tripura | RoC Guwahati / Tripura | `U74999TR2016SGC013499` | https://www.zaubacorp.com/company/AGARTALA-SMART-CITY-LIMITED/U74999TR2016SGC013499 |
| `TS` | Telangana | RoC Hyderabad | `U46630TS2026PTC228010` | https://www.falconebiz.com/company/companies_roc_wise/RoC_Hyderabad.html *(listing page)* |
| `TZ` | Tamil Nadu | RoC Coimbatore | `L17111TZ1994PLC004797` | https://www.zaubacorp.com/SALONA-COTSPIN-LIMITED-L17111TZ1994PLC004797 |
| `UP` | Uttar Pradesh | RoC Kanpur / Uttar Pradesh-I | `U74999UP2016SGC085631` | https://www.zaubacorp.com/LUCKNOW-SMART-CITY-LIMITED-U74999UP2016SGC085631 |
| `UR` | Uttarakhand | RoC Uttarakhand (legacy code) | `U24112UR1969PTC003266` | https://www.zaubacorp.com/companies-list/state-UTTARAKHAND/pincode-263126/companytype-PTC/listed-Unlisted/status-Under%20process%20of%20striking%20off/age-F-company.html *(listing page)* |
| `UT` | Uttarakhand | RoC Uttarakhand | `U46304UT2026PTC020950` | https://www.falconebiz.com/company/PTC-VENTURES-PRIVATE-LIMITED-U46304UT2026PTC020950 |
| `UW` | Uttar Pradesh | RoC Uttar Pradesh-II / Noida (from 16 Feb 2026) | `U94990UW2026NPL261937` | https://www.falconebiz.com/company/UP-EO-FORUM-U94990UW2026NPL261937 |
| `WB` | West Bengal | RoC Kolkata-I / legacy West Bengal | `L16005WB1910PLC001985` | https://www.zaubacorp.com/ITC-LIMITED-L16005WB1910PLC001985 |
| `WR` | West Bengal | RoC Kolkata-II (from 16 Feb 2026) | `U47912WR2026PTC298415` | https://www.falconebiz.com/company/ZENROC-INTERNATIONAL-PRIVATE-LIMITED-U47912WR2026PTC298415 |

*(Also note: other real CINs tested in `tests.js` — `U63999DC2026PTC471952` and `U62013UW2026PTC262670` — came from ZaubaCorp / FalconEbiz search snippets; the direct company-page URLs resolved above are listed in this table.)*

## Excluded / Unverified Codes

- `CG`: explicitly rejected at positions 7–8 with a suggestion to use `CT` (Chhattisgarh).
- `BH`, `DH`, `GU`, `LA`, `MI`, `PO`, `UK`: excluded because they were seen only in third-party blogs or general abbreviation lists with no verified real CIN.

## Known Uncertainties / Unverified Items

- **Entity existence**: format matching does not connect to MCA21 and cannot prove a company or LLP exists, is active, or has not been struck off.
- **Company type codes**: validated against the 12 codes documented in the FIU-IND manual and MCA guides. Obscure legacy codes outside this set (if any exist in historical MCA dumps) would be flagged at positions 13–15.
- **Pre-2014 `OPC`**: accepted without warning, because existing private companies can convert to OPCs and it was not confirmed whether their original incorporation year is retained in the CIN.
- **All-zero NIC (`00000`) or serial (`000000`)**: accepted as numeric digits.
- **NIC validity by year**: only checked as 5 numeric digits (`0–9`), not matched against a year-versioned NIC table.
- **Source links**: 15 of the 47 state/RoC code links above point to RoC/state/search listing pages rather than individual company profile pages, and destination pages were not fetched/scraped when resolving the HTTP 302 `Location` headers.
