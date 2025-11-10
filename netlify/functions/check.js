// netlify/functions/check.js
// Node 18+ has global fetch. No external deps needed.

const BASE_URL = "https://www.jessoreboard.gov.bd/resultjbh25/";
const POST_URL = "https://www.jessoreboard.gov.bd/resultjbh25/result.php";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  "Referer": BASE_URL,
  "Origin": "https://www.jessoreboard.gov.bd",
};

const ROLL_TD_INDEX = 1;
const NAME_TD_INDEX = 3;
const COLLEGE_TD_INDEX = 19;
const GPA_TD_INDEX = 21;

const TD_PATTERN = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
const TAG_STRIP = /<[^>]+>/gi;

function stripTags(s) {
  return String(s).replace(TAG_STRIP, " ").replace(/\s+/g, " ").trim();
}

function getAllTDs(html) {
  const out = [];
  let m;
  while ((m = TD_PATTERN.exec(html)) !== null) {
    out.push(stripTags(m[1] ?? ""));
  }
  return out;
}

function normalizeGPA(g) {
  if (!g) return "";
  const s = String(g).trim();
  if (/^(?i:fail(?:ed)?|f)$/i.test(s)) return "Fail";
  if (/^\d+(?:\.\d{1,2})?$/.test(s)) {
    let v = Math.min(5, Math.max(0, parseFloat(s)));
    return v.toFixed(2);
  }
  return s;
}

function shortenCollege(name) {
  if (!name) return "";
  const parts = name.match(/[A-Za-z]+/g) || [];
  if (!parts.length) return "";
  return parts.map(w => w[0].toUpperCase()).join(".") + ".";
}

async function fetchResult(roll) {
  const result = {
    roll: String(roll),
    found: false,
    fields: { Roll: "", Name: "", GPA: "", College: "" },
  };

  try {
    // Warm up (ignore errors)
    try { await fetch(BASE_URL, { headers: HEADERS, method: "GET" }); } catch {}

    const form = new URLSearchParams({ roll: String(roll), regno: "" });
    const r = await fetch(POST_URL, {
      method: "POST",
      headers: {
        ...HEADERS,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });

    const html = await r.text();
    const tds = getAllTDs(html);
    const need = Math.max(ROLL_TD_INDEX, NAME_TD_INDEX, COLLEGE_TD_INDEX, GPA_TD_INDEX);
    if (tds.length <= need) return result;

    const rollCell = (tds[ROLL_TD_INDEX] || "").trim();
    const nameCell = (tds[NAME_TD_INDEX] || "").trim();
    const collegeCell = shortenCollege((tds[COLLEGE_TD_INDEX] || "").trim());
    const gpaCell = normalizeGPA((tds[GPA_TD_INDEX] || "").trim());

    if (rollCell || nameCell || gpaCell) {
      result.found = true;
      result.fields.Roll = rollCell || String(roll);
      result.fields.Name = nameCell;
      result.fields.GPA = gpaCell;
      result.fields.College = collegeCell;
    }
    return result;
  } catch (e) {
    result.error = String(e?.message || e);
    return result;
  }
}

exports.handler = async (event) => {
  try {
    const roll = parseInt((event.queryStringParameters?.roll ?? "").trim(), 10);
    if (!Number.isInteger(roll)) {
      return {
        statusCode: 400,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ok: false, error: "missing or invalid roll" }),
      };
    }

    const data = await fetchResult(roll);
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true, data }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: false, error: String(err?.message || err) }),
    };
  }
};