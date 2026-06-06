/**
 * KAMA_NET v3.0 — HTTP + WebSocket Server (Render-ready)
 * Установка: npm install ws
 * Запуск:    node server.js
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = process.env.PORT || 8080;

// HTTP — раздаём messenger.html из папки public/
const server = http.createServer((req, res) => {
  const file = path.join(__dirname, 'public', 'messenger.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
});

// WebSocket поверх того же HTTP-сервера
const wss = new WebSocket.Server({ server });

// nick -> { ws, guid, nick }
const clients = new Map();

function generateGUID() {
  return 'xxxx-xxxx-xxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16)
  );
}

function getUserList() {
  return [...clients.values()].map(c => ({
    nick: c.nick,
    id: c.guid  // никогда не передаём реальный IP!
  }));
}

function broadcast(data) {
  const str = JSON.stringify(data);
  clients.forEach(c => {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(str);
  });
}

wss.on('connection', (ws) => {
  let nick = null;
  const guid = generateGUID();

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {

      case 'join': {
        const n = String(msg.nick || '').toUpperCase().trim().slice(0, 20);
        if (!n || n.length < 2) return ws.send(JSON.stringify({ type: 'error', text: 'BAD_NICK' }));
        if (clients.has(n)) return ws.send(JSON.stringify({ type: 'error', text: 'NICK_TAKEN' }));
        nick = n;
        clients.set(nick, { ws, guid, nick });
        ws.send(JSON.stringify({ type: 'joined', nick, users: getUserList() }));
        broadcast({ type: 'user_joined', nick, users: getUserList() });
        console.log(`[+] ${nick} joined (id: ${guid})`);
        break;
      }

      case 'dm': {
        if (!nick) return;
        const to = String(msg.to || '');
        const target = clients.get(to);
        if (!target || target.ws.readyState !== WebSocket.OPEN) {
          return ws.send(JSON.stringify({ type: 'error', text: 'USER_OFFLINE', to }));
        }
        target.ws.send(JSON.stringify({
          type: 'dm',
          from: nick,
          text: msg.text,
          pubKey: msg.pubKey || null,
          time: new Date().toISOString()
        }));
        break;
      }

      case 'key_exchange': {
        if (!nick) return;
        const to = String(msg.to || '');
        const target = clients.get(to);
        if (!target) return;
        target.ws.send(JSON.stringify({
          type: 'key_exchange',
          from: nick,
          pubKey: msg.pubKey
        }));
        break;
      }
    }
  });

  ws.on('close', () => {
    if (!nick) return;
    clients.delete(nick);
    console.log(`[-] ${nick} left`);
    broadcast({ type: 'user_left', nick, users: getUserList() });
  });

  ws.on('error', () => {
    if (nick) clients.delete(nick);
  });
});

server.listen(PORT, () => {
  console.log(`KAMA_NET running on port ${PORT}`);
  console.log('IPs are NOT logged. Messages are NOT stored.');
});
