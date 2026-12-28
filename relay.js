// Đường truyền cho phòng online: mọi gói tin đi qua một máy chủ MQTT công cộng,
// nên không cần hai máy nối thẳng với nhau. Giữ giao diện giống PeerJS để online.js dùng.
(() => {
  const BROKER = () => window.BD_BROKER || 'wss://broker.emqx.io:8084/mqtt';
  const ROOT = 'beatdrift-cj/v1/';
  const uid = () => Math.random().toString(36).slice(2, 10);
  class Emitter {
    constructor() { this.h = {}; }
    on(e, f) { (this.h[e] = this.h[e] || []).push(f); return this; }
    emit(e, v) { (this.h[e] || []).forEach(f => f(v)); }
  }
  const client = will => mqtt.connect(BROKER(), { clientId: 'bd_' + uid(), keepalive: 30, connectTimeout: 10000,
    will: { topic: will.topic, payload: JSON.stringify(will.msg), qos: 1, retain: false } });
  const read = buf => { try { return JSON.parse(buf.toString()) || {}; } catch (e) { return {}; } };

  class Conn extends Emitter {
    constructor(put) { super(); this.put = put; this.open = false; }
    send(d) { if (this.open) this.put({ k: 'data', d }); }
    close() { if (!this.open) return; this.open = false; this.emit('close'); }
  }

  window.Peer = class extends Emitter {
    constructor(id) {
      super();
      this.destroyed = false; this.disconnected = false; this.mq = null; this.conns = new Map();
      if (typeof id === 'string') this.host(id); else setTimeout(() => this.emit('open'), 0);
    }
    pub(topic, msg) { if (this.mq) this.mq.publish(topic, JSON.stringify(msg), { qos: 1 }); }
    watchdog(ok) { return setTimeout(() => { if (!ok() && !this.destroyed) this.emit('error', { type: 'network' }); }, 15000); }

    host(id) {
      const base = ROOT + id;
      this.bye = () => this.pub(base + '/all', { k: 'bye' });
      this.mq = client({ topic: base + '/all', msg: { k: 'bye' } });
      let ready = false;
      this.watchdog(() => ready);
      this.mq.on('connect', () => this.mq.subscribe(base + '/up', { qos: 1 }, err => {
        if (!err && !ready) { ready = true; this.emit('open'); }
      }));
      this.mq.on('message', (topic, buf) => {
        const m = read(buf), from = String(m.from || '');
        if (!/^[a-z0-9]{1,12}$/.test(from)) return;
        const down = msg => this.pub(base + '/down/' + from, msg);
        let c = this.conns.get(from);
        if (m.k === 'open') {
          if (!c) { c = new Conn(down); c.open = true; this.conns.set(from, c); this.emit('connection', c); }
          down({ k: 'ok' });
        } else if (m.k === 'data') {
          if (c) c.emit('data', m.d); else down({ k: 'bye' });
        } else if (m.k === 'bye' && c) { this.conns.delete(from); c.close(); }
      });
    }

    connect(id) {
      const base = ROOT + id, me = uid(), up = msg => this.pub(base + '/up', { ...msg, from: me });
      const conn = new Conn(up);
      this.bye = () => up({ k: 'bye' });
      this.mq = client({ topic: base + '/up', msg: { k: 'bye', from: me } });
      let answered = false, wait = null;
      const net = this.watchdog(() => answered || wait !== null);
      this.mq.on('connect', () => this.mq.subscribe([base + '/all', base + '/down/' + me], { qos: 1 }, err => {
        if (err || answered) return;
        clearTimeout(net); up({ k: 'open' });
        clearTimeout(wait);
        // máy chủ tới được mà chủ phòng không trả lời: không có phòng này
        wait = setTimeout(() => { if (!answered && !this.destroyed) this.emit('error', { type: 'peer-unavailable' }); }, 6000);
      }));
      this.mq.on('message', (topic, buf) => {
        const m = read(buf);
        if (m.k === 'ok' && !answered) { answered = true; clearTimeout(wait); conn.open = true; conn.emit('open'); }
        else if (m.k === 'data' && conn.open) conn.emit('data', m.d);
        else if (m.k === 'bye' && answered) conn.close();
      });
      return conn;
    }

    reconnect() {}
    destroy() {
      if (this.destroyed) return;
      if (this.bye) this.bye();
      this.destroyed = true;
      if (this.mq) this.mq.end();
    }
  };
  // đóng tab thì báo cho phòng biết ngay
  const live = new Set(), Base = window.Peer;
  window.Peer = class extends Base { constructor(...a) { super(...a); live.add(this); } };
  addEventListener('pagehide', () => live.forEach(p => { if (!p.destroyed && p.bye) p.bye(); }));
})();
