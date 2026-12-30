import type { ArenaId, ArenaSize, FighterLoadout, SquadConfig } from './types';

export type NetRole = 'none' | 'host' | 'guest';

export interface RemoteInputPacket {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  joyX: number;
  joyZ: number;
  attack: boolean;
  attackHeld: boolean;
  skill1: boolean;
  skill2: boolean;
  skill1Slide?: boolean;
  skill2Slide?: boolean;
  comboSkill?: boolean;
  scroll: boolean;
  sub: boolean;
  summon: boolean;
  ult: boolean;
  gum: boolean;
  dash: boolean;
}

export interface NetEventHandlers {
  onRoomCreated?: (code: string) => void;
  onRoomJoined?: (code: string) => void;
  onPeerJoined?: () => void;
  onPeerLeft?: (msg: string) => void;
  onRoomError?: (msg: string) => void;
  onLobbySync?: (payload: {
    loadout: FighterLoadout;
    squad?: SquadConfig;
    ready: boolean;
    arenaChoice?: ArenaId | 'random';
    arenaSize?: ArenaSize;
  }) => void;
  onStartMatch?: (payload: {
    arenaChoice: ArenaId | 'random';
    arenaSize?: ArenaSize;
    p1: FighterLoadout;
    p2: FighterLoadout;
    squadP1?: SquadConfig;
    squadP2?: SquadConfig;
  }) => void;
  onRemoteInput?: (input: RemoteInputPacket) => void;
  onFrameSync?: (frame: unknown) => void;
  onNextPick?: (payload: { loadout: FighterLoadout; ready: boolean }) => void;
  onRematch?: () => void;
  onBackLobby?: () => void;
}

// =========================================================================
// Minimal Zero-Dependency MQTT v3.1.1 over WebSocket (QoS 0 Cloud Relay)
// Enables 100% free serverless cross-network multiplayer on GitHub Pages!
// =========================================================================
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeVarLen(len: number): number[] {
  const out: number[] = [];
  let x = len;
  do {
    let b = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) b |= 128;
    out.push(b);
  } while (x > 0);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function encodeUtf8Field(str: string): Uint8Array {
  const bytes = encoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function buildMqttConnect(clientId: string): Uint8Array {
  const varHead = new Uint8Array([0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04, 0x02, 0x00, 0x3c]);
  const payload = encodeUtf8Field(clientId);
  const body = concatBytes([varHead, payload]);
  return concatBytes([new Uint8Array([0x10, ...encodeVarLen(body.length)]), body]);
}

function buildMqttSubscribe(packetId: number, topic: string): Uint8Array {
  const head = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const body = concatBytes([head, encodeUtf8Field(topic), new Uint8Array([0x00])]);
  return concatBytes([new Uint8Array([0x82, ...encodeVarLen(body.length)]), body]);
}

function buildMqttUnsubscribe(packetId: number, topic: string): Uint8Array {
  const head = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const body = concatBytes([head, encodeUtf8Field(topic)]);
  return concatBytes([new Uint8Array([0xa2, ...encodeVarLen(body.length)]), body]);
}

function buildMqttPublish(topic: string, text: string): Uint8Array {
  const topicBytes = encodeUtf8Field(topic);
  const payloadBytes = encoder.encode(text);
  const body = concatBytes([topicBytes, payloadBytes]);
  return concatBytes([new Uint8Array([0x30, ...encodeVarLen(body.length)]), body]);
}

const CLOUD_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

function isLocalLanHost(): boolean {
  if (typeof location === 'undefined') return true;
  const h = location.hostname;
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h.startsWith('192.168.') ||
    h.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private transport: 'local' | 'cloud' = 'local';
  private rxBuf: Uint8Array = new Uint8Array(0);
  private pingTimer: number | null = null;
  private packetId = 1;
  private cloudTopicIn = '';
  private cloudTopicOut = '';
  private clientId = 'wd_' + Math.random().toString(36).slice(2, 10);
  private activeGuestId = '';
  private joinRetryTimer: number | null = null;
  private joinTimeoutTimer: number | null = null;
  private rttTimer: number | null = null;

  public role: NetRole = 'none';
  public roomCode = '';
  public peerConnected = false;
  public rttMs = 0;
  public handlers: NetEventHandlers = {};

  public get isCloudRelay(): boolean {
    return this.transport === 'cloud';
  }

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => {
        if (this.role !== 'none') this.leaveRoom();
      });
    }
  }

  private clearJoinTimers(): void {
    if (this.joinRetryTimer !== null) {
      window.clearTimeout(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
    if (this.joinTimeoutTimer !== null) {
      window.clearTimeout(this.joinTimeoutTimer);
      this.joinTimeoutTimer = null;
    }
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.rttTimer !== null) {
      window.clearInterval(this.rttTimer);
      this.rttTimer = null;
    }
  }

  private startRttProbe(): void {
    if (this.rttTimer !== null) window.clearInterval(this.rttTimer);
    this.rttTimer = window.setInterval(() => {
      if (this.peerConnected && this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send('rtt_ping', performance.now());
      }
    }, 2200);
  }

  private connect(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(this.ws);
    }
    // Use local /ws server on localhost/LAN; on GitHub Pages or if local fails, use free Cloud WSS!
    if (isLocalLanHost()) {
      return this.connectLocal().catch(() => this.connectCloud());
    }
    return this.connectCloud();
  }

  private connectLocal(): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${proto}://${location.host}/ws`;
      const ws = new WebSocket(url);
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch { /* ignore */ }
          reject(new Error('本地联机服务响应超时'));
        }
      }, 2200);

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.transport = 'local';
        this.ws = ws;
        this.startRttProbe();
        resolve(ws);
      };
      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error('本地联机服务不可用'));
        }
      };
      ws.onclose = () => this.handleClose(ws);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type: string;
            code?: string;
            message?: string;
            payload?: unknown;
          };
          this.dispatch(msg);
        } catch {
          // ignore
        }
      };
    });
  }

  private async connectCloud(): Promise<WebSocket> {
    let lastErr: Error = new Error('无法连接公网云联机通道，请检查网络');
    for (const brokerUrl of CLOUD_BROKERS) {
      try {
        return await this.connectMqttBroker(brokerUrl);
      } catch (e) {
        lastErr = e as Error;
      }
    }
    throw lastErr;
  }

  private connectMqttBroker(url: string): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url, ['mqtt']);
      ws.binaryType = 'arraybuffer';
      this.rxBuf = new Uint8Array(0);
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch { /* ignore */ }
          reject(new Error('云联机服务器连接超时'));
        }
      }, 7000);

      ws.onopen = () => {
        ws.send(buildMqttConnect(this.clientId));
      };
      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error('无法连接到公网云联机节点'));
        }
      };
      ws.onclose = () => {
        this.stopPing();
        this.handleClose(ws);
      };
      ws.onmessage = (ev) => {
        const chunk = new Uint8Array(ev.data as ArrayBuffer);
        this.rxBuf = concatBytes([this.rxBuf, chunk]);
        this.consumeMqttBuffer(() => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            this.transport = 'cloud';
            this.ws = ws;
            this.stopPing();
            this.pingTimer = window.setInterval(() => {
              if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(new Uint8Array([0xc0, 0x00]));
              }
            }, 24000);
            this.startRttProbe();
            resolve(ws);
          }
        });
      };
    });
  }

  private consumeMqttBuffer(onConnAck: () => void): void {
    let latestFramePayload: unknown = undefined;
    let hasLatestFrame = false;
    while (this.rxBuf.length >= 2) {
      const header = this.rxBuf[0];
      let mult = 1;
      let remLen = 0;
      let idx = 1;
      let complete = false;
      while (idx < this.rxBuf.length) {
        const byte = this.rxBuf[idx++];
        remLen += (byte & 0x7f) * mult;
        if ((byte & 0x80) === 0) {
          complete = true;
          break;
        }
        mult *= 128;
        if (idx > 5) break;
      }
      if (!complete || this.rxBuf.length < idx + remLen) break;

      const body = this.rxBuf.slice(idx, idx + remLen);
      this.rxBuf = this.rxBuf.slice(idx + remLen);

      const pktType = header & 0xf0;
      if (pktType === 0x20) {
        // CONNACK
        onConnAck();
      } else if (pktType === 0x30) {
        // PUBLISH
        if (body.length < 2) continue;
        const topicLen = (body[0] << 8) | body[1];
        const qos = (header >> 1) & 0x03;
        const payloadStart = 2 + topicLen + (qos > 0 ? 2 : 0);
        if (payloadStart > body.length) continue;
        const text = decoder.decode(body.slice(payloadStart));
        try {
          const msg = JSON.parse(text) as {
            type: string;
            code?: string;
            guestId?: string;
            message?: string;
            payload?: unknown;
          };
          // Collapse TCP burst of queued frame snapshots -> ONLY apply the newest frame!
          if (msg.type === 'frame') {
            latestFramePayload = msg.payload;
            hasLatestFrame = true;
          } else {
            this.handleCloudMessage(msg);
          }
        } catch {
          // ignore malformed
        }
      }
    }
    if (hasLatestFrame) {
      this.handlers.onFrameSync?.(latestFramePayload);
    }
  }

  private handleCloudMessage(msg: {
    type: string;
    code?: string;
    guestId?: string;
    message?: string;
    payload?: unknown;
  }): void {
    if (msg.type === 'join_req' && this.role === 'host') {
      const gid = msg.guestId ?? '';
      if (!this.peerConnected || this.activeGuestId === gid) {
        this.activeGuestId = gid;
        this.peerConnected = true;
        this.publishCloud({ type: 'join_ok', code: this.roomCode, guestId: gid });
        this.handlers.onPeerJoined?.();
      } else {
        this.publishCloud({ type: 'join_full', code: this.roomCode, guestId: gid });
      }
      return;
    }

    if (msg.type === 'join_ok' && msg.guestId === this.clientId) {
      this.clearJoinTimers();
      this.role = 'guest';
      this.roomCode = msg.code ?? this.roomCode;
      this.peerConnected = true;
      this.handlers.onRoomJoined?.(this.roomCode);
      return;
    }

    if (msg.type === 'join_full' && msg.guestId === this.clientId) {
      this.clearJoinTimers();
      this.unsubscribeCloud();
      this.role = 'none';
      this.roomCode = '';
      this.handlers.onRoomError?.('该房间已满员（2/2）');
      return;
    }

    this.dispatch(msg);
  }

  private handleClose(ws: WebSocket): void {
    if (this.ws === ws) this.ws = null;
    this.clearJoinTimers();
    if (this.role !== 'none') {
      const wasConnected = this.peerConnected;
      this.role = 'none';
      this.roomCode = '';
      this.peerConnected = false;
      if (wasConnected) this.handlers.onPeerLeft?.('网络连接已断开');
    }
  }

  private publishCloud(obj: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.cloudTopicOut) return;
    this.ws.send(buildMqttPublish(this.cloudTopicOut, JSON.stringify(obj)));
  }

  private subscribeCloud(topic: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.packetId = (this.packetId % 65000) + 1;
    this.ws.send(buildMqttSubscribe(this.packetId, topic));
  }

  private unsubscribeCloud(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.cloudTopicIn) {
      this.packetId = (this.packetId % 65000) + 1;
      this.ws.send(buildMqttUnsubscribe(this.packetId, this.cloudTopicIn));
    }
    this.cloudTopicIn = '';
    this.cloudTopicOut = '';
  }

  private dispatch(msg: { type: string; code?: string; message?: string; payload?: unknown }): void {
    switch (msg.type) {
      case 'room_created':
        this.role = 'host';
        this.roomCode = msg.code ?? '';
        this.peerConnected = false;
        this.handlers.onRoomCreated?.(this.roomCode);
        break;
      case 'room_joined':
        this.role = 'guest';
        this.roomCode = msg.code ?? '';
        this.peerConnected = true;
        this.handlers.onRoomJoined?.(this.roomCode);
        break;
      case 'peer_joined':
        this.peerConnected = true;
        this.handlers.onPeerJoined?.();
        break;
      case 'peer_left':
        this.peerConnected = false;
        this.activeGuestId = '';
        if (this.role === 'guest') {
          if (this.transport === 'cloud') this.unsubscribeCloud();
          this.role = 'none';
          this.roomCode = '';
        }
        this.handlers.onPeerLeft?.(msg.message ?? '好友已离开');
        break;
      case 'room_error':
        this.handlers.onRoomError?.(msg.message ?? '加入房间失败');
        break;
      case 'lobby_sync':
        this.handlers.onLobbySync?.(
          msg.payload as {
            loadout: FighterLoadout;
            ready: boolean;
            arenaChoice?: ArenaId | 'random';
            arenaSize?: ArenaSize;
          },
        );
        break;
      case 'start_match':
        this.handlers.onStartMatch?.(
          msg.payload as {
            arenaChoice: ArenaId | 'random';
            arenaSize?: ArenaSize;
            p1: FighterLoadout;
            p2: FighterLoadout;
          },
        );
        break;
      case 'input':
        this.handlers.onRemoteInput?.(msg.payload as RemoteInputPacket);
        break;
      case 'frame':
        this.handlers.onFrameSync?.(msg.payload);
        break;
      case 'rtt_ping':
        this.send('rtt_pong', msg.payload);
        break;
      case 'rtt_pong':
        if (typeof msg.payload === 'number') {
          this.rttMs = Math.max(1, Math.round(performance.now() - msg.payload));
        }
        break;
      case 'next_pick':
        this.handlers.onNextPick?.(msg.payload as { loadout: FighterLoadout; ready: boolean });
        break;
      case 'rematch':
        this.handlers.onRematch?.();
        break;
      case 'back_lobby':
        this.handlers.onBackLobby?.();
        break;
    }
  }

  public async createRoom(): Promise<void> {
    const ws = await this.connect();
    if (this.transport === 'local') {
      ws.send(JSON.stringify({ type: 'create_room' }));
      return;
    }
    this.unsubscribeCloud();
    const code = String(1000 + Math.floor(Math.random() * 9000));
    this.role = 'host';
    this.roomCode = code;
    this.peerConnected = false;
    this.activeGuestId = '';
    this.cloudTopicIn = `wudousai/v1/${code}/h`;
    this.cloudTopicOut = `wudousai/v1/${code}/g`;
    this.subscribeCloud(this.cloudTopicIn);
    this.handlers.onRoomCreated?.(code);
  }

  public async joinRoom(code: string): Promise<void> {
    const clean = code.trim();
    const ws = await this.connect();
    if (this.transport === 'local') {
      ws.send(JSON.stringify({ type: 'join_room', code: clean }));
      return;
    }
    this.clearJoinTimers();
    this.unsubscribeCloud();
    this.roomCode = clean;
    this.peerConnected = false;
    this.cloudTopicIn = `wudousai/v1/${clean}/g`;
    this.cloudTopicOut = `wudousai/v1/${clean}/h`;
    this.subscribeCloud(this.cloudTopicIn);

    const sendReq = () => this.publishCloud({ type: 'join_req', code: clean, guestId: this.clientId });
    // Small delay after SUBSCRIBE so broker registers subscription before Host replies
    window.setTimeout(sendReq, 160);
    this.joinRetryTimer = window.setTimeout(sendReq, 1600);
    this.joinTimeoutTimer = window.setTimeout(() => {
      if (!this.peerConnected) {
        this.unsubscribeCloud();
        this.role = 'none';
        this.roomCode = '';
        this.handlers.onRoomError?.(`房间 ${clean} 不存在或房主已离开，请核对 4 位房号`);
      }
    }, 5200);
  }

  public leaveRoom(): void {
    this.clearJoinTimers();
    if (this.transport === 'local') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'leave_room' }));
      }
    } else if (this.role !== 'none') {
      this.publishCloud({
        type: 'peer_left',
        message: this.role === 'host' ? '房主已离开房间' : '好友已退出房间',
      });
      this.unsubscribeCloud();
    }
    this.role = 'none';
    this.roomCode = '';
    this.peerConnected = false;
    this.activeGuestId = '';
  }

  public send(type: string, payload?: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.transport === 'local') {
      this.ws.send(JSON.stringify({ type, payload }));
    } else {
      this.publishCloud({ type, payload });
    }
  }

  /**
   * Backpressure-guarded frame broadcast! Drops a redundant frame snapshot when
   * the WebSocket send buffer already has >4KB queued, preventing multi-second
   * TCP/MQTT lag buildup on mobile 4G/5G networks.
   */
  public sendFrame(payload: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 4096) return;
    this.send('frame', payload);
  }
}

export const net = new MultiplayerClient();
