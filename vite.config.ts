import os from 'node:os';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { defineConfig, type Plugin } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';

interface Room {
  code: string;
  host: WebSocket | null;
  guest: WebSocket | null;
}

function getLanIps(): string[] {
  const nets = os.networkInterfaces();
  const virtualRe = /vmware|virtualbox|vbox|vethernet|hyper-v|radmin|zerotier|tailscale|wsl|loopback|docker|tap|tun|bluetooth/i;
  const preferred: string[] = [];
  const fallback: string[] = [];
  for (const [name, list] of Object.entries(nets)) {
    const isVirtual = virtualRe.test(name);
    for (const info of list ?? []) {
      if (info.family === 'IPv4' && !info.internal) {
        const isPrivateLan =
          info.address.startsWith('192.168.') ||
          info.address.startsWith('10.') ||
          /^172\.(1[6-9]|2\d|3[01])\./.test(info.address);
        if (!isVirtual && isPrivateLan) preferred.push(info.address);
        else fallback.push(info.address);
      }
    }
  }
  return [...preferred, ...fallback];
}

function attachMultiplayerServer(httpServer: Server | null): void {
  if (!httpServer) return;
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });
  const rooms = new Map<string, Room>();
  const socketRoom = new Map<WebSocket, { room: Room; role: 'host' | 'guest' }>();

  const send = (ws: WebSocket | null, msg: unknown) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  };

  const genCode = (): string => {
    for (let i = 0; i < 40; i++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      if (!rooms.has(code)) return code;
    }
    return String(Date.now()).slice(-4);
  };

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (!req.url?.startsWith('/ws')) return;
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let data: { type?: string; code?: string; payload?: unknown };
      try {
        data = JSON.parse(String(raw));
      } catch {
        return;
      }

      if (data.type === 'create_room') {
        const prev = socketRoom.get(ws);
        if (prev) leaveRoom(ws);
        const code = genCode();
        const room: Room = { code, host: ws, guest: null };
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
        const prev = socketRoom.get(ws);
        if (prev) leaveRoom(ws);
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

      // Low-latency peer relay for lobby sync, inputs, frames & BO3 picks
      const binding = socketRoom.get(ws);
      if (!binding) return;
      const target = binding.role === 'host' ? binding.room.guest : binding.room.host;
      send(target, data);
    });

    ws.on('close', () => leaveRoom(ws));
  });

  function leaveRoom(ws: WebSocket): void {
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
}

function wudousaiMultiplayerPlugin(): Plugin {
  const lanApiMiddleware = (req: IncomingMessage, res: { setHeader: (k: string, v: string) => void; end: (s: string) => void }, next: () => void) => {
    if (req.url === '/api/lan-ip') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ips: getLanIps() }));
      return;
    }
    next();
  };

  return {
    name: 'wudousai-multiplayer-ws',
    configureServer(server) {
      server.middlewares.use(lanApiMiddleware);
      attachMultiplayerServer(server.httpServer as unknown as Server | null);
    },
    configurePreviewServer(server) {
      server.middlewares.use(lanApiMiddleware);
      attachMultiplayerServer(server.httpServer as unknown as Server | null);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [wudousaiMultiplayerPlugin()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 5173,
    allowedHosts: true,
  },
});
