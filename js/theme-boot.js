// 고른 색상 테마를 화면을 그리기 전에 붙인다(깜빡임 방지). 모듈이 아닌 작은 스크립트로 head에서 바로 실행한다.
(function () {
  var COLORS = { forest: ['#f1f5f2', '#121815'], sunset: ['#f7f3ee', '#18130f'], lavender: ['#f4f3f8', '#141320'], blossom: ['#f8f3f4', '#18121a'], white: ['#f7f8f9', '#131517'] };
  var theme = null;
  try { theme = localStorage.getItem('baro-trip:theme'); } catch (e) { /* 기본 테마 */ }
  if (!COLORS[theme]) return;
  document.documentElement.dataset.theme = theme;
  var metas = document.querySelectorAll('meta[name="theme-color"]');
  if (metas[0]) metas[0].content = COLORS[theme][0];
  if (metas[1]) metas[1].content = COLORS[theme][1];
}());
