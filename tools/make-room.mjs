// '파일로 저장'으로 받은 일정으로 새 공유 일정을 만든다.
//   node tools/make-room.mjs 일정.json room.json
// 출력된 firebase 명령을 실행하면 전용 링크가 열린다. 링크를 아는 사람은 누구나 고칠 수 있으니 저장소에 올리지 않는다.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { normalizeTrip } from '../js/trip.js';
import { toTree } from '../js/tree.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('사용법: node tools/make-room.mjs 일정.json room.json');
  process.exit(1);
}
const id = randomBytes(18).toString('base64url');
const trip = normalizeTrip(JSON.parse(await readFile(input, 'utf8')));
await writeFile(output, JSON.stringify({ trip: toTree(trip) }, null, 2));
console.log(`npx firebase-tools database:set /trips/${id} ${output}`);
console.log(`전용 링크: https://kortiger-s.github.io/BaroTripManager/#r=${id}`);
