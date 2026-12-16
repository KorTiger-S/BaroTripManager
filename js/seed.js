import { REVISION } from './trip.js';

// 처음 열었을 때 보이는 예시 일정. 이 저장소는 공개되어 있으니 실제 일정은 적지 않는다.
export const SEED = {
  title: '예시: 오키나와 2박 3일',
  start: '2027-03-01',
  spot: { name: '나하', lat: 26.21, lon: 127.68 },
  days: [
    {
      title: '나하 도착',
      zoom: 12,
      note: '둘러보기용 예시입니다.',
      items: [
        { time: '11:00', kind: 'move', title: '인천공항 출발', place: '인천국제공항 제1여객터미널', route: false },
        { time: '14:00', kind: 'move', title: '나하공항 도착', place: '那覇空港 国際線ターミナル' },
        { time: '15:30', kind: 'move', title: '렌트카 픽업', note: 'ETC 카드 함께 받기', place: 'マリオレンタカー 那覇空港店' },
        { time: '18:00', kind: 'food', title: '저녁 식사', place: '那覇 国際通り' },
      ],
    },
    {
      title: '북부와 중부',
      zoom: 9,
      note: '',
      items: [
        { time: '10:00', kind: 'see', title: '츄라우미 수족관', place: '沖縄美ら海水族館', url: 'https://churaumi.okinawa/' },
        { time: '13:00', kind: 'see', title: '돌고래쇼', note: '수족관에서 도보', place: 'オキちゃん劇場', route: false },
        { kind: 'food', title: '점심 식사' },
        { time: '17:00', kind: 'see', title: '아메리칸 빌리지', place: '美浜アメリカンビレッジ' },
      ],
    },
    {
      title: '귀국',
      zoom: 10,
      note: '',
      items: [
        { time: '12:00', kind: 'move', title: '렌트카 반납', place: 'マリオレンタカー 那覇空港店' },
        { time: '13:00', kind: 'move', title: '나하공항 도착, 수속', place: '那覇空港 国際線ターミナル' },
      ],
    },
  ],
  todos: [
    { text: '국제운전면허증 준비' },
    { text: '렌트카 예약' },
  ],
};

// 기본 일정에 나오는 장소의 좌표(위도, 경도). 구글 지도 기준이다.
export const PLACES = {
  '인천국제공항 제1여객터미널': [37.449076, 126.451809],
  '那覇空港': [26.206398, 127.651119],
  '那覇空港 国内線ターミナル': [26.206479, 127.651216],
  '那覇空港 国際線ターミナル': [26.206398, 127.651119],
  'マリオレンタカー 那覇空港店': [26.179989, 127.655159],
  '那覇 国際通り': [26.215147, 127.684745],
  '美浜アメリカンビレッジ': [26.315877, 127.754007],
  '今帰仁そば': [26.696485, 127.94146],
  '沖縄美ら海水族館': [26.694338, 127.878013],
  'オキちゃん劇場': [26.692801, 127.875754],
  'イルカラグーン 海洋博公園': [26.693395, 127.875919],
  '琉の国 本店 本部町': [26.674895, 127.891339],
};

// 예전에 저장한 일정에 나중에 생긴 장소와 경로 정보를 채운다. 사용자가 적은 장소는 그대로 둔다.
export function upgradeSaved(raw) {
  if (raw?.rev >= REVISION) return raw;
  const known = SEED.days.flatMap((d) => d.items);
  for (const day of raw?.days ?? []) {
    day.zoom ??= SEED.days.find((d) => d.title === day.title)?.zoom;
    for (const item of day.items ?? []) {
      const match = known.find((i) => i.title === item.title);
      if (item.route === undefined || !item.place) item.route = match?.route ?? true;
      item.place ||= match?.place ?? '';
    }
  }
  return raw;
}
