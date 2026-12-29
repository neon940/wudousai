import type { ArenaId, ArenaSize, FighterLoadout } from './types';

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
  skill3: boolean;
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
  onLobbySync?: (payload: { loadout: FighterLoadout; ready: boolean; arenaChoice?: ArenaId | 'random'; arenaSize?: ArenaSize }) => void;
  onStartMatch?: (payload: { arenaChoice: ArenaId | 'random'; arenaSize?: ArenaSize; p1: FighterLoadout; p2: FighterLoadout }) => void;
  onRemoteInput?: (input: RemoteInputPacket) => void;
  onFrameSync?: (frame: unknown) => void;
  onNextPick?: (payload: { loadout: FighterLoadout; ready: boolean }) => void;
  onRematch?: () => void;
  onBackLobby?: () => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  public role: NetRole = 'none';
  public roomCode = '';
  public peerConnected = false;
  public handlers: NetEventHandlers = {};

  private connect(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(this.ws);
    }
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${proto}://${location.host}/ws`;
      const ws = new WebSocket(url);
      ws.onopen = () => {
        this.ws = ws;
        resolve(ws);
      };
      ws.onerror = () => reject(new Error('无法连接到联机房间服务器'));
      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (this.role !== 'none') {
          const wasConnected = this.peerConnected;
          this.role = 'none';
          this.roomCode = '';
          this.peerConnected = false;
          if (wasConnected) this.handlers.onPeerLeft?.('网络连接已断开');
        }
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type: string; code?: string; message?: string; payload?: unknown };
          this.dispatch(msg);
        } catch {
          // ignore malformed packet
        }
      };
    });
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
        if (this.role === 'guest') {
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
          msg.payload as { loadout: FighterLoadout; ready: boolean; arenaChoice?: ArenaId | 'random'; arenaSize?: ArenaSize },
        );
        break;
      case 'start_match':
        this.handlers.onStartMatch?.(
          msg.payload as { arenaChoice: ArenaId | 'random'; arenaSize?: ArenaSize; p1: FighterLoadout; p2: FighterLoadout },
        );
        break;
      case 'input':
        this.handlers.onRemoteInput?.(msg.payload as RemoteInputPacket);
        break;
      case 'frame':
        this.handlers.onFrameSync?.(msg.payload);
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
    ws.send(JSON.stringify({ type: 'create_room' }));
  }

  public async joinRoom(code: string): Promise<void> {
    const ws = await this.connect();
    ws.send(JSON.stringify({ type: 'join_room', code: code.trim() }));
  }

  public leaveRoom(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    }
    this.role = 'none';
    this.roomCode = '';
    this.peerConnected = false;
  }

  public send(type: string, payload?: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type, payload }));
  }
}

export const net = new MultiplayerClient();
