// Firebase Realtime Database 주소. 비워 두면 함께 고치기 기능이 꺼진다.
// 주소 자체는 비밀이 아니다. 일정은 전용 링크의 무작위 값을 알아야만 열린다(database.rules.json).
export const DATABASE_URL = 'https://barotripmanager-default-rtdb.asia-southeast1.firebasedatabase.app';

// 구글 로그인(여행 목록을 기기끼리 맞추기). 둘 다 비워 두면 로그인 단추가 보이지 않는다.
// 둘 다 비밀이 아니다(웹 앱 설정 값). Firebase 콘솔 > 프로젝트 설정 > 일반 > 웹 앱의 apiKey,
// Authentication > 로그인 방법 > Google > 웹 SDK 구성의 웹 클라이언트 ID.
export const FIREBASE_API_KEY = 'AIzaSyDIvHAY6PpWWqg56bXA1cMg1FOs1MNbJ0Q';
export const GOOGLE_CLIENT_ID = '344611297168-fr84acu0b7vn45d4sbsubv7p6udcmdpe.apps.googleusercontent.com';
