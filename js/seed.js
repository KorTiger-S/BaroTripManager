// 처음 열었을 때 보이는 예시 일정. 이 저장소는 공개되어 있으니 실제 일정은 적지 않는다.
export const SEED = {
  title: '예시: 오키나와 2박 3일',
  start: '2027-03-01',
  spot: { name: '나하', lat: 26.21, lon: 127.68 },
  days: [
    {
      title: '나하 도착',
      note: '둘러보기용 예시입니다.',
      items: [
        { time: '11:00', kind: 'move', title: '인천공항 출발', place: '인천국제공항 제1여객터미널' },
        { time: '14:00', kind: 'move', title: '나하공항 도착', place: '那覇空港 国際線ターミナル' },
        { time: '15:30', kind: 'move', title: '렌트카 픽업', note: 'ETC 카드 함께 받기', place: 'マリオレンタカー 那覇空港店' },
        { time: '18:00', kind: 'food', title: '저녁 식사', place: '那覇 国際通り' },
      ],
    },
    {
      title: '북부와 중부',
      note: '',
      items: [
        { time: '10:00', kind: 'see', title: '츄라우미 수족관', place: '沖縄美ら海水族館', url: 'https://churaumi.okinawa/' },
        { time: '13:00', kind: 'see', title: '돌고래쇼', note: '수족관에서 도보', place: 'オキちゃん劇場' },
        { kind: 'food', title: '점심 식사' },
        { time: '17:00', kind: 'see', title: '아메리칸 빌리지', place: '美浜アメリカンビレッジ' },
      ],
    },
    {
      title: '귀국',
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
