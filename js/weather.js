// Open-Meteo 일별 예보. 키가 필요 없고 16일 뒤까지 나온다.
const KEY = 'baro-trip:weather';
const FRESH_MS = 60 * 60 * 1000;

const LABELS = [
  [[0], '맑음'], [[1, 2], '구름 조금'], [[3], '흐림'], [[45, 48], '안개'],
  [[51, 53, 55, 56, 57], '이슬비'], [[61, 63, 65, 66, 67], '비'], [[71, 73, 75, 77, 85, 86], '눈'],
  [[80, 81, 82], '소나기'], [[95, 96, 99], '뇌우'],
];
const label = (code) => LABELS.find(([codes]) => codes.includes(code))?.[1] ?? '';

export function parseForecast(daily) {
  return Object.fromEntries(daily.time.map((date, i) => [date, {
    label: label(daily.weather_code[i]),
    max: daily.temperature_2m_max[i],
    min: daily.temperature_2m_min[i],
    rain: daily.precipitation_sum[i],
    chance: daily.precipitation_probability_max[i],
  }]));
}

// { at, days } 또는 null. 연결이 안 되면 마지막으로 받은 예보를 돌려준다.
export async function loadForecast({ lat, lon }) {
  let cached = null;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.lat === lat && saved?.lon === lon) cached = saved;
  } catch { /* 저장된 예보가 없거나 깨졌으면 새로 받는다 */ }
  if (cached && Date.now() - cached.at < FRESH_MS) return cached;

  const query = new URLSearchParams({
    latitude: lat, longitude: lon, timezone: 'Asia/Tokyo', forecast_days: 16,
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max',
  });
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`);
    if (!res.ok) return cached;
    const fresh = { lat, lon, at: Date.now(), days: parseForecast((await res.json()).daily) };
    try { localStorage.setItem(KEY, JSON.stringify(fresh)); } catch { /* 저장 못 해도 화면에는 보여준다 */ }
    return fresh;
  } catch {
    return cached;
  }
}
