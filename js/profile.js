// 여행자 프로필: 모든 여행자 목록, 내 팔로우, 얼굴(사진 또는 곰), 프로필 만들기·고치기 창.
// 처음 구글 로그인을 마치면 프로필 만들기 창이 한 번 열린다(회원가입). 나중에 하기를 고르면 공개할 때 다시 묻는다.
import { account } from './account.js';
import { loadCreatorPhoto, loadCreators, loadFollows, nickOwner, saveProfile, setFollow } from './community.js';
import { shrinkAvatar } from './covers.js';
import { BEARS, BEAR_NAMES, LINKS, MAX_BIO, bearSrc, defaultBear, nickKey, nickProblem, normalizeLink } from './creators.js';
import { h } from './dom.js';

const $ = (id) => document.getElementById(id);
const FRESH_MS = 60000;
const ASKED = 'baro-trip:profile-asked'; // 프로필 만들기를 '나중에' 한 계정

let app = null;
let creators = new Map();
let loadedAt = 0;
let follows = null; // { uid, set }
const photos = new Map(); // uid → data URL 또는 null(없음), 받는 중이면 Promise

export function initProfile(deps) { app = deps; }

export const creatorsNow = () => creators;
export const creatorOf = (uid) => creators.get(uid) ?? null;
export const myProfile = () => (account() ? creators.get(account().uid) ?? null : null);
export const following = () => follows?.set ?? new Set();

export async function refreshCreators(force = false) {
  if (force || Date.now() - loadedAt >= FRESH_MS) {
    try {
      creators = await loadCreators();
      loadedAt = Date.now();
    } catch { /* 지난번 목록을 쓴다 */ }
  }
  const me = account();
  if (me && follows?.uid !== me.uid) {
    try { follows = { uid: me.uid, set: await loadFollows() }; } catch { follows = null; }
  }
  if (!me) follows = null;
  return creators;
}

/* ---------- 얼굴 ---------- */

// 사진을 올렸으면 사진, 아니면 고른 곰 캐릭터. 사진은 처음 볼 때 한 번 받아 둔다.
// photo: 주지 않으면 그 사람의 사진, null이면 곰, 문자열이면 그 사진(프로필 창의 미리 보기)
export function avatar(uid, { size = 40, bear = null, photo } = {}) {
  const c = creators.get(uid);
  const pick = bear ?? c?.bear ?? defaultBear(uid);
  const own = photo === undefined && c?.photo;
  const cached = typeof photos.get(uid) === 'string' ? photos.get(uid) : null;
  const img = h('img', {
    className: `avatar creator-face bear-${pick}`, alt: '', width: size, height: size, loading: 'lazy',
    src: photo || (own && cached) || bearSrc(pick),
  });
  // 곰 그림은 네모 안을 거의 채워 동그라미에 귀·발이 잘리므로 크기의 10%만큼 띄운다. 사진이 오면 없앤다.
  const pad = () => {
    const isBear = img.src.includes('icons/bears/');
    img.style.padding = isBear ? `${Math.round(size * 0.1)}px` : '0';
    img.style.objectFit = isBear ? 'contain' : 'cover';
  };
  pad();
  img.addEventListener('load', pad);
  if (own) img.dataset.face = uid;
  if (own && !photos.has(uid)) {
    photos.set(uid, loadCreatorPhoto(uid).then((url) => {
      photos.set(uid, url);
      if (url) for (const el of document.querySelectorAll(`img[data-face="${uid}"]`)) el.src = url;
    }, () => photos.delete(uid)));
  }
  return img;
}

/* ---------- 팔로우 ---------- */

// 바뀐 뒤 팔로우 중이면 true. 로그인이나 내 프로필이 없으면 그것부터 안내한다.
export async function toggleFollow(uid) {
  const me = account();
  if (!me) {
    app.toast('로그인하면 마음에 드는 여행자를 팔로우할 수 있어요.');
    app.openAccount();
    return null;
  }
  if (uid === me.uid) return null;
  if (!follows) await refreshCreators();
  if (!follows) { app.toast('인터넷 연결을 확인해 주세요.'); return null; }
  const on = !follows.set.has(uid);
  try {
    const count = await setFollow(uid, on);
    if (on) follows.set.add(uid);
    else follows.set.delete(uid);
    const c = creators.get(uid);
    if (c) c.followers = count;
    app.toast(on ? `${c?.nick ?? '여행자'}님을 팔로우했습니다. 새 일정이 여행 홈의 ‘팔로우 소식’에 보여요.` : '팔로우를 끊었습니다.');
    return on;
  } catch (error) {
    app.toast(error.message || '잠시 뒤 다시 눌러 주세요.');
    return null;
  }
}

/* ---------- 프로필 만들기·고치기 창 ---------- */

// 로그인한 뒤: 프로필이 없고 '나중에'를 고른 적이 없으면 만들기 창을 연다.
// before: 창을 열기 직전에 할 일(로그인 창 닫기)
export async function askProfileAfterLogin(before = null) {
  const me = account();
  if (!me) return;
  await refreshCreators(true);
  if (creators.has(me.uid)) return;
  let asked = [];
  try { asked = JSON.parse(localStorage.getItem(ASKED)) ?? []; } catch { /* 처음 */ }
  if (asked.includes(me.uid)) return;
  before?.();
  openProfile({ first: true });
}

function rememberAsked(uid) {
  try {
    const asked = JSON.parse(localStorage.getItem(ASKED) ?? '[]');
    if (!asked.includes(uid)) localStorage.setItem(ASKED, JSON.stringify([...asked, uid]));
  } catch { /* 다음 로그인 때 다시 묻는다 */ }
}

// first: 처음 로그인한 뒤의 회원가입 창. then: 저장한 뒤 할 일(예: 공개하기 창 다시 열기)
export function openProfile({ first = false, then = null } = {}) {
  const me = account();
  if (!me) { app.openAccount(); return; }
  const before = creators.get(me.uid) ?? null;
  const dialog = $('profile-dialog');
  const form = dialog.querySelector('form');
  let photo; // undefined: 그대로, null: 지움, 문자열: 새 사진
  let bear = before?.bear ?? Math.floor(Math.random() * BEARS);
  const making = !before;
  $('profile-heading').textContent = making ? '여행자 프로필 만들기' : '프로필 고치기';
  $('profile-intro').hidden = !making;
  $('profile-later').hidden = !first;
  $('profile-cancel').hidden = first;
  $('profile-save').textContent = making ? '프로필 만들기' : '저장';
  $('profile-links').replaceChildren(...Object.entries(LINKS).map(([k, l]) => h('label', {}, l.name,
    h('input', { name: `link-${k}`, type: 'text', inputMode: 'url', autocomplete: 'off', placeholder: l.hint, value: before?.links[k] ?? '' }))));
  $('profile-bears').replaceChildren(...Array.from({ length: BEARS }, (_, i) => h('button', {
    type: 'button', className: `bear-pick bear-${i}`, 'aria-label': BEAR_NAMES[i], title: BEAR_NAMES[i], 'aria-pressed': String(i === bear),
    // 곰을 누르면 그 곰이 프로필 사진이 된다(올린 사진은 저장할 때 지운다)
    onclick: () => { bear = i; if (hasPhoto()) photo = null; drawFace(); },
  }, h('img', { src: bearSrc(i), alt: '', width: 44, height: 44 }))));
  const hasPhoto = () => (photo === undefined ? Boolean(before?.photo) : Boolean(photo));
  function drawFace() {
    // 그대로면 저장된 사진(받는 중이면 받은 뒤 바뀐다), 지웠으면 곰, 새로 골랐으면 그 사진
    $('profile-face').replaceChildren(avatar(me.uid, { size: 88, bear, ...(photo === undefined ? {} : { photo }) }));
    $('profile-photo-remove').hidden = !hasPhoto();
    $('profile-photo-pick').textContent = hasPhoto() ? '사진 바꾸기' : '사진 올리기';
    for (const b of $('profile-bears').children) b.setAttribute('aria-pressed', String(!hasPhoto() && b.classList.contains(`bear-${bear}`)));
  }
  $('profile-photo-pick').onclick = () => { $('profile-file').value = ''; $('profile-file').click(); };
  $('profile-file').onchange = async () => {
    const url = await shrinkAvatar($('profile-file').files[0]);
    if (!url) { app.toast('이 파일은 사진으로 읽지 못했습니다. JPG나 PNG 사진을 골라 주세요.'); return; }
    photo = url;
    drawFace();
  };
  $('profile-photo-remove').onclick = () => { photo = null; drawFace(); };
  // 닉네임: 적는 동안 쓸 수 있는지 알려 준다.
  const state = $('profile-nick-state');
  let checking = 0;
  form.elements.nick.oninput = () => {
    const nick = form.elements.nick.value.trim();
    const problem = nickProblem(nick);
    const ticket = ++checking;
    state.className = 'nick-state';
    if (!nick) { state.textContent = '한글, 영문, 숫자, 밑줄(_)로 2~20글자'; return; }
    if (problem) { state.textContent = problem; state.classList.add('bad'); return; }
    if (before && nickKey(nick) === nickKey(before.nick)) { state.textContent = '지금 쓰는 닉네임입니다.'; return; }
    state.textContent = '확인하는 중…';
    setTimeout(async () => {
      if (ticket !== checking) return;
      try {
        const owner = await nickOwner(nick);
        if (ticket !== checking) return;
        const free = !owner || owner === me.uid;
        state.textContent = free ? '쓸 수 있는 닉네임입니다.' : '이미 다른 여행자가 쓰고 있습니다.';
        state.classList.add(free ? 'good' : 'bad');
      } catch {
        if (ticket === checking) state.textContent = '인터넷이 연결되면 확인합니다.';
      }
    }, 350);
  };
  app.openDialog('profile-dialog', { nick: before?.nick ?? '', bio: before?.bio ?? '' }, {
    onClose: () => { if (first && dialog.returnValue !== 'saved') rememberAsked(me.uid); },
  });
  form.elements.nick.oninput();
  drawFace();
  const error = form.querySelector('.form-error');
  const save = $('profile-save');
  form.onsubmit = async (event) => {
    if (event.submitter?.value !== 'save') return;
    event.preventDefault();
    const nick = form.elements.nick.value.trim();
    const problem = nickProblem(nick);
    if (problem) { error.textContent = problem; form.elements.nick.focus(); return; }
    const bio = form.elements.bio.value.replace(/\s+/g, ' ').trim().slice(0, MAX_BIO);
    const links = {};
    for (const k of Object.keys(LINKS)) {
      const raw = form.elements[`link-${k}`].value.trim();
      if (!raw) continue;
      const href = normalizeLink(k, raw);
      if (!href) { error.textContent = `${LINKS[k].name} 주소를 확인해 주세요.`; form.elements[`link-${k}`].focus(); return; }
      links[k] = href;
    }
    save.disabled = true;
    save.textContent = '저장하는 중…';
    try {
      if (!before || nickKey(nick) !== nickKey(before.nick)) {
        const owner = await nickOwner(nick);
        if (owner && owner !== me.uid) throw new Error('이미 다른 여행자가 쓰고 있는 닉네임입니다.');
      }
      await saveProfile({ nick, bio, bear, links }, before, photo);
      if (photo !== undefined) photos.set(me.uid, photo);
      creators.set(me.uid, { uid: me.uid, nick, bio, bear, links, photo: hasPhoto(), at: before?.at || Date.now(), followers: before?.followers ?? 0 });
      dialog.close('saved');
      app.toast(making ? `${nick}님, 반가워요! 일정을 공개하면 이 프로필로 보입니다.` : '프로필을 저장했습니다.');
      app.onProfileChange?.();
      then?.();
    } catch (err) {
      error.textContent = err.message || '저장하지 못했습니다. 인터넷 연결을 확인해 주세요.';
    } finally {
      save.disabled = false;
      save.textContent = making ? '프로필 만들기' : '저장';
    }
  };
}
