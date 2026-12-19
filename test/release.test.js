import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { bundleVersion, bundled, stampedVersion } from '../tools/stamp.mjs';

const root = new URL('../', import.meta.url);
const sw = await readFile(new URL('sw.js', root), 'utf8');

test('오프라인 묶음에 모든 스크립트가 들어 있다', async () => {
  const scripts = (await readdir(new URL('js/', root))).map((name) => `js/${name}`);
  assert.deepEqual(scripts.filter((path) => !bundled(sw).includes(path)), []);
});

test('sw.js의 VERSION이 파일 내용과 맞다 (다르면 npm run stamp)', async () => {
  assert.equal(stampedVersion(sw), await bundleVersion(sw));
});
