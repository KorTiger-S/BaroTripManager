// sw.js의 VERSION을 지금 파일 내용에 맞춘다: npm run stamp
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

export const bundled = (sw) => [.../const FILES = \[([\s\S]*?)\];/.exec(sw)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
export const stampedVersion = (sw) => /const VERSION = '(\w+)';/.exec(sw)[1];

async function contents(path) {
  const data = await readFile(new URL(path === './' ? 'index.html' : path, root));
  // 그림 같은 이진 파일은 그대로 해시한다. 글자로 읽으면 바이트가 바뀌어 기기의 검사와 어긋난다.
  return /\.(png|webp|jpe?g|gif|ico|woff2)$/.test(path) ? data : data.toString('utf8').replaceAll('\r\n', '\n');
}

export async function bundleVersion(sw, read = contents) {
  const hashes = await Promise.all(bundled(sw).map(async (path) => sha256(await read(path))));
  return sha256(hashes.join()).slice(0, 16);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = new URL('sw.js', root);
  const sw = await readFile(file, 'utf8');
  const version = await bundleVersion(sw);
  await writeFile(file, sw.replace(/const VERSION = '\w+';/, `const VERSION = '${version}';`));
  console.log(version === stampedVersion(sw) ? `그대로 ${version}` : `새 버전 ${version}`);
}
