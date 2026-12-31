// Chơi online: máy các người chơi nối thẳng với nhau (qua máy chủ trung gian, xem relay.js). Chưa vào phòng thì vẫn chơi đơn như cũ.
(() => {
  const VER = 'v18', MAX = 4, PREFIX = 'beatdrift-cj-';
  const LOOK = [['#ffc857', '#c2456b'], ['#5ee0ff', '#2f6fd0'], ['#c9a0ff', '#3f9b6a'], ['#ff8fb3', '#b8572b']];
  let peer = null, up = null, me = null, list = [], seenPose = 0, seq = 0, last = '';
  let players = [], nextId = 2, setting = null;   // chỉ chủ phòng dùng
  const inRoom = () => me !== null, isHost = () => me === 1;

  const el = (tag, text, parent) => { const e = document.createElement(tag); e.textContent = text || ''; if (parent) parent.append(e); return e; };
  const field = (text, size, parent) => {
    const box = el('input', '', el('label', text, parent));
    box.type = 'text'; box.maxLength = size; box.style.cssText = 'font:inherit;width:9em';
    box.addEventListener('keydown', e => e.stopPropagation());   // phím trong ô gõ không điều khiển game
    return box;
  };
  const panel = el('div'); panel.className = 'opts';
  const nameBox = field('Your name', 10, panel), create = el('button', 'Create room', panel);
  const codeBox = field('Room code', 5, panel), join = el('button', 'Join room', panel);
  try { nameBox.value = localStorage.getItem('bd-name') || ''; } catch (e) {}
  nameBox.addEventListener('change', () => { try { localStorage.setItem('bd-name', nameBox.value.trim()); } catch (e) {} });
  const info = el('span', 'Chơi đơn (hoặc tạo phòng để chơi cùng bạn) · online ' + VER, panel);
  const copy = el('button', 'Copy invite link', panel); copy.hidden = true;
  const table = el('p', '', panel); table.style.cssText = 'flex-basis:100%;margin:0;white-space:pre-line';
  document.querySelector('h1').after(panel);
  codeBox.value = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  if (codeBox.value) info.textContent = 'Bạn được mời: gõ tên rồi bấm Join room';

  const realStart = start, realPause = pause, realRunBots = runBots;
  start = (...a) => { if (!inRoom()) return realStart(...a); if (isHost()) hostStart(); };
  pause = (...a) => { if (!inRoom()) return realPause(...a); };
  runBots = (...a) => { if (!inRoom()) return realRunBots(...a); };

  const myName = () => nameBox.value.trim() || 'Player';
  const lock = on => { for (const e of [create, join, nameBox, codeBox]) e.disabled = on; };
  const ready = () => {
    if (Object.keys(BUFS).length < Object.keys(MP3S).length) { info.textContent = 'Đang nạp nhạc, bấm lại sau vài giây'; return false; }
    if (st === 'play') { info.textContent = 'Chơi xong bài này rồi hãy vào phòng'; return false; }
    return true;
  };
  function fail(text) {
    if (peer) peer.destroy();
    peer = up = null; me = null; list = []; players = []; lock(false); copy.hidden = true; table.textContent = '';
    $('pause').hidden = false;
    for (const id of ['start', 'pause', 'song', 'diff']) $(id).disabled = false;
    info.textContent = text;
  }
  function enter() { $('pause').hidden = true; if (st === 'pause') st = 'menu'; }

  // mạng chập chờn thì chờ 10 giây, vẫn chưa nối lại mới coi là thoát
  const watch = (conn, gone) => conn.on('iceStateChanged', s => {
    if (s === 'failed' || s === 'closed') gone();
    if (s === 'disconnected') setTimeout(() => {
      const now = conn.peerConnection && conn.peerConnection.iceConnectionState;
      if (now !== 'connected' && now !== 'completed') gone();
    }, 10000);
  });

  // không để đứng im: lỗi gì cũng hiện ra màn hình
  function open(id) {
    try {
      if (!window.mqtt || !window.Peer) throw new Error('thiếu file, hãy tải lại trang');
      return new Peer(id, window.BD_PEER);
    } catch (e) { fail('Lỗi (' + VER + '): ' + e.message); return null; }
  }

  // ---- chủ phòng ----
  const all = msg => { players.forEach(p => p.conn && p.conn.open && p.conn.send(msg)); receive(msg); };
  const sendRoom = () => all({ type: 'room', setting, players: players.map(({ id, name, state }) => ({ id, name, state })) });
  function hostStart() {
    if (players.some(p => p.state.st === 'play')) return;
    players.forEach(p => { p.state = { st: 'play', score: 0, av: p.state.av }; });
    all({ type: 'start', setting });
  }
  function accept(conn) {
    let p = null;
    conn.on('data', m => {
      if (!m) return;
      if (m.type === 'hello' && !p) {
        if (players.length >= MAX) { conn.send({ type: 'full' }); return; }
        p = { id: nextId++, conn, name: String(m.name).slice(0, 10), state: { av: avCode(m.av) } };
        players.push(p);
        conn.send({ type: 'you', id: p.id });
        sendRoom();
      }
      if (m.type === 'state' && p && m.state) { p.state = m.state; all({ type: 'state', id: p.id, state: p.state }); }
    });
    const gone = () => { if (p && players.includes(p)) { players = players.filter(q => q !== p); sendRoom(); } };
    conn.on('close', gone); conn.on('error', gone);
    watch(conn, gone);
  }
  create.onclick = async () => {
    create.blur();
    if (!ready()) return;
    lock(true);
    if (!await pickAvatar('Tạo phòng')) return lock(false); info.textContent = 'Đang tạo phòng...';
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const code = Array.from({ length: 5 }, () => abc[Math.random() * abc.length | 0]).join('');
    if (!(peer = open(PREFIX + code))) return;
    peer.on('open', () => {
      me = 1; nextId = 2; codeBox.value = code; copy.hidden = false; enter();
      players = [{ id: 1, name: myName(), state: { av: myAv } }];
      setting = { song: $('song').value, diff: $('diff').value };
      sendRoom();
    });
    peer.on('connection', accept);
    const me_ = peer, back = () => { if (peer === me_ && me_.disconnected && !me_.destroyed) me_.reconnect(); };
    me_.on('disconnected', () => setTimeout(back, 2000));
    document.addEventListener('visibilitychange', back);
    // mất máy chủ ghép cặp thì người đang trong phòng vẫn chơi tiếp được
    peer.on('error', () => { if (!inRoom()) fail('Không tạo được phòng (không tới được máy chủ, ' + VER + ')'); });
  };

  // ---- khách ----
  join.onclick = async () => {
    join.blur();
    const code = codeBox.value.trim().toUpperCase();
    if (!code) { info.textContent = 'Gõ mã phòng trước'; return; }
    if (!ready()) return;
    lock(true);
    if (!await pickAvatar('Vào phòng')) return lock(false);
    info.textContent = 'Đang nối vào phòng ' + code + '...';
    if (!(peer = open())) return;
    const timer = setTimeout(() => { if (!inRoom()) fail('Không nối được, thử đổi mạng (vd phát 4G)'); }, 20000);
    peer.on('open', () => {
      up = peer.connect(PREFIX + code, { reliable: true });
      up.on('open', () => up.send({ type: 'hello', name: myName(), av: myAv }));
      up.on('data', m => {
        if (m.type === 'full') { clearTimeout(timer); fail('Phòng đủ 4 người rồi'); }
        else if (m.type === 'you') { clearTimeout(timer); me = m.id; enter(); }
        else receive(m);
      });
      const lost = () => { clearTimeout(timer); if (up) fail('Mất kết nối với chủ phòng'); };
      up.on('close', lost); up.on('error', lost);
      watch(up, lost);
    });
    peer.on('error', e => { if (!inRoom()) { clearTimeout(timer); fail(e.type === 'peer-unavailable' ? 'Không có phòng ' + code : 'Không nối được, thử lại sau'); } });
  };

  // ---- chung ----
  function rivals() {
    return list.filter(p => p.id !== me).map((p, i) => ({ id: p.id, name: p.name, hair: LOOK[i][0], top: LOOK[i][1], av: avCode(p.state.av),
      score: p.state.score || 0, combo: 0, pose: -1, at: -9, seq: 0 }));
  }
  function show() {
    const rows = [...list].sort((a, b) => (b.state.score || 0) - (a.state.score || 0));
    table.textContent = rows.map((p, i) => (i + 1) + '. ' + p.name + (p.id === 1 ? ' (chủ phòng)' : '') + ': ' +
      (p.state.score || 0) + ({ play: ' · đang nhảy', fail: ' · hết HP', end: ' · xong' }[p.state.st] || '')).join('\n');
    const busy = list.some(p => p.state.st === 'play');
    for (const id of ['start', 'song', 'diff']) $(id).disabled = !isHost() || busy;
    info.textContent = 'Phòng ' + codeBox.value.toUpperCase() + (isHost() ? ': chọn bài rồi bấm Start' : ': chờ chủ phòng bấm Start');
  }
  function receive(m) {
    if (!inRoom()) return;
    if (m.type === 'room') {
      list = m.players;
      if (!isHost()) { $('song').value = m.setting.song; $('diff').value = m.setting.diff; }
      show();
    }
    if (m.type === 'state') {
      const p = list.find(q => q.id === m.id); if (p) p.state = m.state;
      const b = bots.find(q => q.id === m.id);
      if (b) {
        b.av = avCode(m.state.av); b.score = +m.state.score || 0; b.combo = +m.state.combo || 0;
        if (m.state.seq !== b.seq) { b.seq = m.state.seq; b.pose = m.state.pose; b.at = performance.now(); }
      }
      show();
    }
    if (m.type === 'start') {
      $('song').value = m.setting.song; $('diff').value = m.setting.diff;
      list.forEach(p => { p.state = { st: 'play', score: 0, av: p.state.av }; });
      document.activeElement.blur();
      realStart();
      bots = rivals(); newCast(); show();
    }
  }
  for (const id of ['song', 'diff']) $(id).addEventListener('change', () => {
    if (inRoom() && isHost()) { setting = { song: $('song').value, diff: $('diff').value }; sendRoom(); }
  });
  copy.onclick = () => {
    copy.blur();
    const link = location.origin + location.pathname + '?room=' + codeBox.value;
    navigator.clipboard.writeText(link).then(() => { copy.textContent = 'Copied!'; }, () => { info.textContent = link; });
  };
  setInterval(() => {
    if (!inRoom()) return;
    if (pose.at !== seenPose) { seenPose = pose.at; seq++; }
    const state = { st, score: st === 'menu' ? 0 : score || 0, combo: st === 'menu' ? 0 : combo || 0, pose: pose.d, seq, av: myAv };
    const text = JSON.stringify(state);
    if (text === last) return;
    last = text;
    if (isHost()) { players[0].state = state; all({ type: 'state', id: 1, state }); }
    else if (up && up.open) up.send({ type: 'state', state });
  }, 150);
})();
