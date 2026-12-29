// Bảng điểm chung cho bản online: giữ một bản ghi trên máy chủ MQTT công cộng (retained).
// Máy nào vào cũng gộp bảng của mình với bảng chung, nên máy chủ có xoá thì người chơi sau tự đăng lại.
(() => {
  if (!window.mqtt) return;
  const TOPIC = 'beatdrift-cj/v1/board';
  const mq = mqtt.connect(window.BD_BROKER || 'wss://broker.emqx.io:8084/mqtt',
    { clientId: 'bdb_' + Math.random().toString(36).slice(2, 10), keepalive: 30, connectTimeout: 10000 });
  let remote = '[]', timer = null;
  const push = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const mine = JSON.stringify(TOP.data);
      if (mq.connected && mine !== remote && TOP.data.length) mq.publish(TOPIC, mine, { qos: 1, retain: true });
    }, 800);
  };
  TOP.publish = push;
  mq.on('connect', () => mq.subscribe(TOPIC, { qos: 1 }, err => { if (!err) push(); }));
  mq.on('message', (topic, buf) => {
    let list;
    try { list = JSON.parse(buf.toString()); } catch (e) { return; }
    if (!Array.isArray(list)) return;
    remote = JSON.stringify(list);
    TOP.merge(list);
    if (TOP.changed) TOP.changed();
    push();
  });
})();
