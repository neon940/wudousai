import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 5173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function getLanIps() {
  const nets = os.networkInterfaces();
  const virtualRe = /vmware|virtualbox|vbox|vethernet|hyper-v|radmin|zerotier|tailscale|wsl|loopback|docker|tap|tun|bluetooth/i;
  const preferred = [];
  const fallback = [];
  for (const [name, list] of Object.entries(nets)) {
    const isVirtual = virtualRe.test(name);
    for (const info of list ?? []) {
      if (info.family === 'IPv4' && !info.internal) {
        const isPrivate =
          info.address.startsWith('192.168.') ||
          info.address.startsWith('10.') ||
          /^172\.(1[6-9]|2\d|3[01])\./.test(info.address);
        if (!isVirtual && isPrivate) preferred.push(info.address);
        else fallback.push(info.address);
      }
    }
  }
  return [...preferred, ...fallback];
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (reqUrl.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }

  if (reqUrl.pathname === '/api/lan-ip') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ips: getLanIps() }));
    return;
  }

  let filePath = path.join(DIST_DIR, reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname);
  if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
});

const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });
const rooms = new Map();
const socketRoom = new Map();

function send(ws, msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function genCode() {
  for (let i = 0; i < 40; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function leaveRoom(ws) {
  const binding = socketRoom.get(ws);
  if (!binding) return;
  socketRoom.delete(ws);
  const { room, role } = binding;
  if (role === 'host') {
    send(room.guest, { type: 'peer_left', message: '房主已离开房间' });
    room.host = null;
    if (room.guest) socketRoom.delete(room.guest);
    rooms.delete(room.code);
  } else {
    room.guest = null;
    send(room.host, { type: 'peer_left', message: '好友已退出房间' });
  }
}

server.on('upgrade', (req, socket, head) => {
  if (!req.url?.startsWith('/ws')) return;
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req);
  });
});

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let data;
    try {
      data = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (data.type === 'create_room') {
      if (socketRoom.has(ws)) leaveRoom(ws);
      const code = genCode();
      const room = { code, host: ws, guest: null };
      rooms.set(code, room);
      socketRoom.set(ws, { room, role: 'host' });
      send(ws, { type: 'room_created', code, role: 'host' });
      return;
    }
    if (data.type === 'join_room') {
      const code = String(data.code ?? '').trim();
      const room = rooms.get(code);
      if (!room || !room.host || room.host.readyState !== WebSocket.OPEN) {
        send(ws, { type: 'room_error', message: `房间 ${code} 不存在或房主已离开` });
        return;
      }
      if (room.guest && room.guest.readyState === WebSocket.OPEN) {
        send(ws, { type: 'room_error', message: `房间 ${code} 已满员（2/2）` });
        return;
      }
      if (socketRoom.has(ws)) leaveRoom(ws);
      room.guest = ws;
      socketRoom.set(ws, { room, role: 'guest' });
      send(ws, { type: 'room_joined', code, role: 'guest' });
      send(room.host, { type: 'peer_joined', code });
      return;
    }
    if (data.type === 'leave_room') {
      leaveRoom(ws);
      return;
    }
    const binding = socketRoom.get(ws);
    if (!binding) return;
    const target = binding.role === 'host' ? binding.room.guest : binding.room.host;
    send(target, data);
  });
  ws.on('close', () => leaveRoom(ws));
});

// Cloud proxy keepalive heartbeat (prevents Render/Zeabur/Nginx from dropping idle lobby rooms!)
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      leaveRoom(ws);
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanIps();
  console.log(`\n🐾 《吴斗赛》联机服务器已启动！`);
  console.log(`   本机访问：http://127.0.0.1:${PORT}/`);
  ips.forEach((ip) => console.log(`   局域网/手机访问：http://${ip}:${PORT}/`));
  console.log(`   跨网公网联机：运行 npm.cmd run tunnel:ssh 获取 https 公网链接发给微信好友即可！\n`);
});
