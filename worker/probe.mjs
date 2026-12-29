// 지정한 시군구들의 단기예보 API를 지금 연속으로 찔러 응답을 진단한다.
// 격자는 regions.json에서 찾고, 키는 환경변수에서만 읽는다(키 노출 금지).
//   PowerShell:  $env:DATA_GO_KR_KEY="발급키"; node worker/probe.mjs 마포구 중랑구
//   (구 이름 생략 시 마포구·중랑구 기본)
import { readFileSync } from "node:fs";

const key = process.env.DATA_GO_KR_KEY;
if (!key) { console.error("환경변수 DATA_GO_KR_KEY 가 없습니다."); process.exit(1); }

const regions = JSON.parse(readFileSync(new URL("./regions.json", import.meta.url)));
const names = process.argv.slice(2);
const targets = (names.length ? names : ["마포구", "중랑구"]).map((name) => {
  for (const sido in regions) {
    const g = regions[sido].sigungu?.[name];
    if (g) return { name, sido, nx: g.nx, ny: g.ny };
  }
  return { name, sido: null };
});

// 지금 KST 기준 base_date/base_time (briefing.ts baseDateTime 과 동일 규칙)
const kst = new Date(Date.now() + 9 * 3600 * 1000);
const ymd = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth()+1).padStart(2,"0")}${String(d.getUTCDate()).padStart(2,"0")}`;
const h = kst.getUTCHours(), min = kst.getUTCMinutes();
let baseDate, baseTime;
if (h > 5 || (h === 5 && min >= 15)) { baseDate = ymd(kst); baseTime = "0500"; }
else { const prev = new Date(kst.getTime() - 24*3600*1000); baseDate = ymd(prev); baseTime = "2300"; }
console.log(`기준: base_date=${baseDate} base_time=${baseTime} (KST ${kst.toISOString().slice(11,16)})\n`);

for (const t of targets) {
  if (!t.sido) { console.log(`[${t.name}] regions.json에 없음\n`); continue; }
  const url = new URL("https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst");
  url.search = new URLSearchParams({
    serviceKey: key, numOfRows: "1000", pageNo: "1", dataType: "JSON",
    base_date: baseDate, base_time: baseTime, nx: String(t.nx), ny: String(t.ny),
  }).toString();

  try {
    const r = await fetch(url.toString());
    const text = await r.text();
    let j;
    try { j = JSON.parse(text); }
    catch {
      console.log(`[${t.name}] HTTP ${r.status} ❌ JSON 아님(한도초과/장애 의심): ${text.slice(0,160)}\n`);
      continue;
    }
    const hdr = j?.response?.header;
    const item = j?.response?.body?.items?.item;
    const n = Array.isArray(item) ? item.length : (item ? 1 : 0);
    console.log(`[${t.name}] HTTP ${r.status} | resultCode=${hdr?.resultCode} (${hdr?.resultMsg}) | items=${n}`);
  } catch (e) {
    console.log(`[${t.name}] fetch 실패: ${e?.message ?? e}`);
  }
}
