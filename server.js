// 라퓨타 서버: 같은 반 친구 섬끼리 무작위 '구름 우편'(선물·방해), 교사 실시간 현황, 설정 동기화
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
// 교사 비밀번호는 Render 환경 그룹(teacher-password)에서만 받음. 없으면 아무도 교사 로그인 불가.
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || process.env.TEACHER_PASS || process.env.TEACHER_PIN || require('crypto').randomBytes(24).toString('hex');
const TEACHER_HASH = require('crypto').createHash('sha256').update('seoyuha:' + TEACHER_PASSWORD).digest('hex');
const DATA_FILE = path.join(process.env.DATA_DIR || __dirname, 'data.json');
const CLASSES = ['6학년 8반', '6학년 9반', '6학년 10반'];
const MAIL_TYPES = { gift: ['seedling', 'recycle', 'wind', 'flowers'], harm: ['trash', 'pipe', 'smog'] };
const COOLDOWN_MS = 15000;

// ---- 저장 데이터 ----
let DB = { settings: null, custom: {}, classes: {} };
try { DB = Object.assign(DB, JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))); } catch (e) {}
function cls(c) {
  if (!DB.classes[c]) DB.classes[c] = { students: {}, finished: [], log: [], mailOn: true };
  return DB.classes[c];
}
let saveT = null;
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { fs.writeFileSync(DATA_FILE, JSON.stringify(DB)); } catch (e) { console.error('저장 실패', e.message); } }, 1500); }

const app = express();
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/health', (q, r) => r.send('ok'));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const lastSend = new Map();
function valid(c, n) { return CLASSES.includes(c) && Number.isInteger(n) && n >= 1 && n <= 30; }
function liveSockets(c) { return [...io.sockets.sockets.values()].filter(s => s.data.cls === c); }
function onlineInGame(c) { const nums = new Set(liveSockets(c).filter(s => s.data.inGame).map(s => s.data.num)); return nums; }
function broadcastOnline(c) {
  // 각 학생에게 '나를 뺀 게임 중 친구 수'를 보냄
  const ing = onlineInGame(c);
  liveSockets(c).forEach(s => s.emit('online', { count: [...ing].filter(n => n !== s.data.num).length }));
}
function tstate() {
  const out = { classes: {} };
  CLASSES.forEach(c => {
    const C = cls(c); const live = liveSockets(c);
    const students = {};
    Object.entries(C.students).forEach(([n, st]) => {
      const socks = live.filter(s => s.data.num === +n);
      students[n] = Object.assign({}, st, { online: socks.length > 0, inGame: socks.some(s => s.data.inGame) });
    });
    out.classes[c] = { students, finished: C.finished.slice(-300), log: C.log.slice(-80), mailOn: C.mailOn };
  });
  return out;
}
let tT = null;
function pushTeachers() { clearTimeout(tT); tT = setTimeout(() => io.to('teachers').emit('tstate', tstate()), 300); }
function cfg(c) { return { settings: DB.settings, custom: DB.custom, mailOn: c ? cls(c).mailOn : true }; }
function now() { return new Date().toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }); }

io.on('connection', so => {
  so.data = {};
  so.emit('config', cfg());

  function touch(d) {
    if (!d || !valid(d.cls, d.num)) return false;
    if (so.data.cls && so.data.cls !== d.cls) { const old = so.data.cls; so.leave('c:' + old); so.data.cls = d.cls; broadcastOnline(old); }
    so.data.cls = d.cls; so.data.num = d.num; so.data.inGame = !!d.inGame;
    so.join('c:' + d.cls);
    const st = cls(d.cls).students[d.num] = cls(d.cls).students[d.num] || {};
    if (d.sum) { st.sum = d.sum; st.t = Date.now(); }
    return true;
  }
  so.on('hello', d => { if (!touch(d)) return; so.emit('config', cfg(d.cls)); broadcastOnline(d.cls); pushTeachers(); save(); });
  so.on('state', d => { if (!touch(d)) return; broadcastOnline(d.cls); pushTeachers(); save(); });
  so.on('record', r => {
    if (!r || !valid(r.cls, r.num)) return;
    const C = cls(r.cls); C.finished.push(r); if (C.finished.length > 600) C.finished.splice(0, C.finished.length - 600);
    pushTeachers(); save();
  });
  so.on('send', (d, ack) => {
    ack = typeof ack === 'function' ? ack : () => {};
    if (!d || !valid(d.cls, d.num) || !MAIL_TYPES[d.kind]) return ack({ ok: false, reason: 'bad' });
    const C = cls(d.cls);
    if (!C.mailOn) return ack({ ok: false, reason: 'off' });
    const key = d.cls + '#' + d.num + '#' + d.kind;
    if (Date.now() - (lastSend.get(key) || 0) < COOLDOWN_MS) return ack({ ok: false, reason: 'wait' });
    const targets = [...onlineInGame(d.cls)].filter(n => n !== d.num);
    if (!targets.length) return ack({ ok: false, reason: 'none' });
    const to = targets[Math.floor(Math.random() * targets.length)];
    const types = MAIL_TYPES[d.kind];
    const type = types[Math.floor(Math.random() * types.length)];
    const id = crypto.randomBytes(6).toString('hex');
    // 받는 학생의 소켓 중 게임 중인 하나에만 전달
    const sock = liveSockets(d.cls).find(s => s.data.num === to && s.data.inGame);
    if (!sock) return ack({ ok: false, reason: 'none' });
    sock.emit('mail', { id, kind: d.kind, type });
    lastSend.set(key, Date.now());
    C.log.push({ id, time: now(), from: d.num, to, kind: d.kind, type });
    if (C.log.length > 400) C.log.splice(0, C.log.length - 400);
    const st = C.students[d.num] = C.students[d.num] || {};
    if (d.kind === 'gift') st.sentG = (st.sentG || 0) + 1; else st.sentH = (st.sentH || 0) + 1;
    ack({ ok: true, type });
    pushTeachers(); save();
  });
  so.on('mailResult', d => {
    if (!d || !valid(d.cls, d.num)) return;
    const e = cls(d.cls).log.find(l => l.id === d.id); if (e) { e.defended = !!d.defended; pushTeachers(); save(); }
  });
  // ---- 교사 ----
  so.on('teacher', (d, ack) => {
    ack = typeof ack === 'function' ? ack : () => {};
    if (!d || d.hash !== TEACHER_HASH) return ack({ ok: false });
    so.data.teacher = true; so.join('teachers'); ack({ ok: true }); so.emit('tstate', tstate());
  });
  so.on('tSettings', d => {
    if (!so.data.teacher || !d) return;
    if (d.settings && typeof d.settings === 'object') DB.settings = d.settings;
    if (d.custom && typeof d.custom === 'object') DB.custom = d.custom;
    save();
    CLASSES.forEach(c => io.to('c:' + c).emit('config', cfg(c)));
  });
  so.on('tMail', d => {
    if (!so.data.teacher || !d || !CLASSES.includes(d.cls)) return;
    cls(d.cls).mailOn = !!d.on; save();
    io.to('c:' + d.cls).emit('config', { mailOn: cls(d.cls).mailOn });
    pushTeachers();
  });
  so.on('disconnect', () => { if (so.data.cls) { broadcastOnline(so.data.cls); pushTeachers(); } });
});

server.listen(PORT, () => console.log('라퓨타 서버 시작: ' + PORT));
