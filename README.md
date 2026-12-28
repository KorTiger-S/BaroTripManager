# 바로트립

휴대폰에서 일행과 함께 보고 고치는 여행 일정 웹앱입니다. 초대 링크 없이 열면 예시 일정이 보입니다.

**https://kortiger-s.github.io/BaroTripManager/**

## 할 수 있는 일

- **여행 목록**. 앱을 열면 처음 보이는 화면이고, 일정 화면에서는 머리말의 '여행 목록'으로 돌아옵니다. 이 기기에서 열어 본 공유 일정이 모이고, 가장 가까운 여행은 파란 표지판으로 맨 위에 보입니다. **새 여행 만들기**로 바로 새 공유 일정을 만듭니다. 예시 일정은 아직 여행이 없을 때만 보입니다.
- 초대 링크를 받은 사람끼리 같은 일정을 실시간으로 고치기, 변경 기록에서 되돌리기
- 날짜별 일정 추가, 수정, 삭제, 다른 날로 옮기기, 완료 표시
- 출발 전 할 일 관리
- 여행 중에는 오늘 날짜와 다음 일정을 자동으로 표시(일본 시각 기준)
- 구글 지도 위에 시간별 일정을 번호로 표시
- 그날 장소를 순서대로 이은 구글 지도 자동차 경로
- 아직 정하지 않은 후보를 날짜별로 모아 두는 **할 만한 것** 목록. 일정을 추가할 때 종류를 **할 만한 것**으로 고르면 들어가고, **일정에 넣기**를 누르면 하루 일정으로 옮겨집니다.
- 일정에 붙이는 **참고 그림**. 공유 일정의 `images/번호`에 그림을 넣고 일정의 `image`에 그 번호를 적으면 링크가 생깁니다. 공유 일정에서만 보이고, 화면에서 올리는 기능은 아직 없습니다.
- 일본 면세(2026년 11월부터의 환급 방식) 안내 팝업. 내용은 `index.html`의 `#tax-dialog`에 있습니다.
- **엔화 → 원화 계산기**. 날짜 탭 오른쪽의 ¥ 단추로 열고, 화면을 내려도 늘 보입니다. 환율은 [Frankfurter](https://frankfurter.dev/)(유럽중앙은행 기준값)에서 받고, 안 되면 [ExchangeRate-API](https://www.exchangerate-api.com/docs/free)에서 받습니다. 인터넷이 없으면 마지막으로 받은 환율을 쓰고, 카드 환율처럼 직접 적은 값도 기억합니다.
- 날짜별 나하 예보([Open-Meteo](https://open-meteo.com/))
- 공유 링크나 JSON 파일로 일정 보내기
- 한 번 연 뒤에는 인터넷 없이도 열기

## 함께 고치기

초대 링크(`#r=` 뒤의 무작위 값)가 열쇠입니다. 로그인은 없고, **링크를 아는 사람은 누구나 보고 고칠 수 있습니다.** 링크를 이 저장소나 공개된 곳에 적지 마세요.

- 바뀐 칸만 보내므로 두 사람이 동시에 고쳐도 서로 덮어쓰지 않습니다. 같은 칸을 고치면 나중 것이 남습니다.
- 연결이 끊긴 동안 고친 내용은 기기에 모아 두었다가 연결되면 저장합니다.
- 링크 없이 쓰면 고친 내용은 그 기기의 브라우저에만 저장됩니다.

데이터는 Firebase Realtime Database에 있습니다. 주소는 `js/config.js`, 접근 규칙은 `database.rules.json`에 있습니다. 새 공유 일정은 앱의 **새 여행 만들기**로 누구나 만들 수 있습니다(아무것도 없는 번호에 처음 쓸 때만 허용). 다른 사람의 일정은 여전히 링크를 알아야만 열립니다.

여행 목록은 서버가 아니라 기기마다 따로 저장됩니다(`js/library.js`). 인터넷 없이 열 수 있는 공유 일정은 마지막으로 본 하나뿐입니다.

```sh
npx firebase-tools deploy --only database          # 접근 규칙 배포
node tools/make-room.mjs 일정.json room.json       # 앱의 '파일로 저장'으로 받은 파일 사용
```

## 지도

일정의 **장소**에서 위치를 정하면 저장하자마자 지도에 나타납니다. 방법은 네 가지입니다.

- 이름을 적고 **찾기**를 눌러 목록에서 고르기. 이 여행에 이미 쓴 장소가 먼저 나오고, 나머지는 OpenStreetMap 자료에서 찾습니다([Nominatim](https://nominatim.org/), [Photon](https://photon.komoot.io/)). 관광지는 한국어로도 잘 찾지만 작은 가게는 없을 때가 많습니다.
- 구글 지도 주소 붙여 넣기. 휴대폰에서 공유한 짧은 주소(`maps.app.goo.gl`)에는 좌표가 없어 이름만 읽습니다.
- 좌표 적기. 예: `26.2064, 127.6511`
- **지도에서 직접 고르기**. 지도를 끌어 핀을 맞춥니다.

위치를 고르지 않고 이름만 적으면 첫 검색 결과를 씁니다. 자주 쓰는 장소의 좌표는 `js/seed.js`의 `PLACES`에 있습니다.

**시간별 일정**은 장소가 있는 일정에 시간순으로 번호를 붙여 보여 줍니다. 지도를 끌면 움직이고, 두 손가락을 벌리거나 **+**를 누르면 확대됩니다. **전체**를 누르면 모든 일정이 다시 보입니다.

**자동차 경로**는 장소를 시간순으로 이어 그립니다. 비행기나 도보처럼 차로 가지 않는 곳은 일정 수정에서 **자동차 경로에 넣기**를 끄세요. 경로가 잘리면 지도 아래의 **지도 범위**를 바꾸세요.

API 키가 필요 없는 삽입 주소(`maps?output=embed`)를 씁니다. 구글이 공식 문서로 보장하는 방식이 아니어서 언젠가 막힐 수 있습니다. 그때는 무료 API 키를 받아 Maps Embed API로 바꾸면 됩니다.

## 개발

빌드 과정과 외부 라이브러리가 없습니다.

```sh
npm start       # http://localhost:8080 (Python 필요)
npm run stamp   # 파일을 고친 뒤 sw.js의 버전 갱신
npm test        # Node.js 20 이상
```

| 파일 | 내용 |
|---|---|
| `js/seed.js` | 예시 일정, 자주 쓰는 장소의 좌표 |
| `js/trip.js` | 일정 데이터 검증, 정렬, 공유 링크 |
| `js/weather.js` | 예보 |
| `js/money.js` | 엔화 계산기, 환율 |
| `js/geo.js`, `js/eventmap.js`, `js/pan.js` | 번호 지도와 끌기, 확대 |
| `js/places.js`, `js/picker.js` | 장소 검색, 위치 고르기 |
| `js/sync.js`, `js/tree.js` | 함께 고치기 |
| `js/library.js` | 여행 목록 |
| `js/app.js` | 화면과 저장 |
| `sw.js` | 오프라인 지원, 새 버전으로 바꾸기 |

`main`에 push하면 GitHub Pages에 배포됩니다. 기기는 파일을 한 묶음으로 받아 두고 쓰며, `sw.js`의 `VERSION`이 바뀌어야 새 묶음을 받습니다. push하기 전에 `npm run stamp`와 `npm test`를 실행하세요. 빠뜨리면 `npm test`가 알려 줍니다. 새 파일은 `sw.js`의 `FILES`에도 넣어야 합니다.

## Claude Code 디자인 도구

이 저장소를 Claude Code로 열면 아래 도구가 함께 켜집니다. 처음 열 때 설치할지 묻습니다.

| 도구 | 하는 일 | 설정 |
|---|---|---|
| [Hallmark](https://github.com/Nutlope/hallmark) | 새 화면 디자인 | `.claude/settings.json` (플러그인) |
| [Astryx](https://github.com/meta/astryx) | Meta의 디자인 시스템 | `.claude/settings.json` (플러그인) |
| [Unslop](https://github.com/heydamir/unslop) | AI가 만든 티가 나는 화면을 찾아 고치기 | `.claude/settings.json` (플러그인) |
| [Hairline](https://github.com/lucasmarkes/hairline) | 포인터에 반응하는 아이소메트릭 선 그림 | `.claude/skills/hairline-*` (`skills-lock.json`) |
| [21st.dev Magic](https://21st.dev/) | UI 부품 검색, 만들기 | `.mcp.json`, 환경 변수 `API_KEY_21ST` 필요 |

21st.dev 키는 https://21st.dev/settings/api-keys 에서 만들어 `API_KEY_21ST`에 넣습니다. 키를 저장소에 적지 마세요. Hairline 스킬은 `npx skills update`로 새 버전을 받습니다.
