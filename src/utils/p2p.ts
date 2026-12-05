import { Peer, DataConnection, MediaConnection } from 'peerjs';
import { P2PMessage, RoomPlayer, PlayerRole } from '../types/multiplayer';

export type MessageHandler = (msg: P2PMessage) => void;
export type StatusHandler = (status: 'disconnected' | 'connecting' | 'connected' | 'error', errorMsg?: string) => void;
export type PlayersUpdateHandler = (players: RoomPlayer[]) => void;
export type RemoteStreamHandler = (peerId: string, stream: MediaStream) => void;

class P2PVoiceManager {
  private peer: Peer | null = null;
  private isHost: boolean = false;
  private roomId: string = '';
  private localPlayer: RoomPlayer | null = null;
  private players: Map<string, RoomPlayer> = new Map();
  private dataConnections: Map<string, DataConnection> = new Map();
  private mediaCalls: Map<string, MediaConnection> = new Map();
  private remoteAudioElements: Map<string, HTMLAudioElement> = new Map();

  // 오디오 스트림 및 음성 감지
  private localStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private speechCheckInterval: number | null = null;
  private isDeafened: boolean = false;

  // 콜백
  private onMessageCallback: MessageHandler | null = null;
  private onStatusCallback: StatusHandler | null = null;
  private onPlayersCallback: PlayersUpdateHandler | null = null;
  private onRemoteStreamCallback: RemoteStreamHandler | null = null;

  public initCallbacks(
    onMessage: MessageHandler,
    onStatus: StatusHandler,
    onPlayers: PlayersUpdateHandler,
    onRemoteStream?: RemoteStreamHandler
  ) {
    this.onMessageCallback = onMessage;
    this.onStatusCallback = onStatus;
    this.onPlayersCallback = onPlayers;
    this.onRemoteStreamCallback = onRemoteStream || null;
  }

  // 방 만들기 (호스트)
  public async createRoom(roomId: string, playerName: string, role: PlayerRole = 'red_spymaster'): Promise<string> {
    this.cleanup();
    this.isHost = true;
    this.roomId = roomId.toUpperCase().trim();

    const hostPeerId = `cn_room_${this.roomId}_host`;
    this.localPlayer = {
      id: hostPeerId,
      name: playerName || '호스트 작전관',
      role,
      isHost: true,
      isMuted: false,
      isSpeaking: false,
    };
    this.players.set(hostPeerId, this.localPlayer);

    return new Promise((resolve, reject) => {
      this.onStatusCallback?.('connecting');
      this.peer = new Peer(hostPeerId, {
        debug: 1,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' },
          ],
        },
      });

      this.peer.on('open', (_id) => {
        this.onStatusCallback?.('connected');
        this.notifyPlayersUpdate();
        resolve(this.roomId);
      });

      this.peer.on('error', (err: any) => {
        console.error('Peer host error:', err);
        if (err.type === 'unavailable-id') {
          this.onStatusCallback?.('error', '이미 사용 중인 방 번호입니다. 다른 번호를 입력하세요.');
        } else {
          this.onStatusCallback?.('error', `연결 오류: ${err.message || err.type}`);
        }
        reject(err);
      });

      // 게스트의 데이터 연결 수신
      this.peer.on('connection', (conn) => {
        this.setupDataConnection(conn);
      });

      // 게스트의 보이스 스트림 수신
      this.peer.on('call', (call) => {
        call.answer(this.localStream || undefined);
        this.setupMediaCall(call);
      });
    });
  }

  // 방 참가하기 (게스트)
  public async joinRoom(roomId: string, playerName: string, role: PlayerRole = 'red_operative'): Promise<void> {
    this.cleanup();
    this.isHost = false;
    this.roomId = roomId.toUpperCase().trim();

    const guestPeerId = `cn_guest_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    this.localPlayer = {
      id: guestPeerId,
      name: playerName || '현장 요원',
      role,
      isHost: false,
      isMuted: false,
      isSpeaking: false,
    };

    return new Promise((resolve, reject) => {
      this.onStatusCallback?.('connecting');
      this.peer = new Peer(guestPeerId, {
        debug: 1,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' },
          ],
        },
      });

      let settled = false;
      const connectTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.onStatusCallback?.('error', '작전실 응답 시간이 초과되었습니다. 방 코드를 다시 확인하세요.');
          this.cleanup();
          reject(new Error('Connection timeout'));
        }
      }, 12000);

      this.peer.on('open', () => {
        const hostPeerId = `cn_room_${this.roomId}_host`;
        const conn = this.peer!.connect(hostPeerId, { reliable: true });

        const handleConnOpen = () => {
          if (settled) return;
          settled = true;
          clearTimeout(connectTimeout);
          this.dataConnections.set(hostPeerId, conn);
          this.onStatusCallback?.('connected');

          // 호스트에게 참가 알림
          this.sendP2PMessage({
            type: 'ROOM_JOIN',
            senderId: this.localPlayer!.id,
            senderName: this.localPlayer!.name,
            payload: { player: this.localPlayer },
            timestamp: Date.now(),
          });

          // 만약 이미 로컬 마이크가 켜져 있다면 호스트에게 콜
          if (this.localStream) {
            const call = this.peer!.call(hostPeerId, this.localStream);
            this.setupMediaCall(call);
          }

          resolve();
        };

        if (conn.open) {
          handleConnOpen();
        } else {
          conn.on('open', handleConnOpen);
        }

        conn.on('data', (data) => {
          this.handleIncomingData(data);
        });

        conn.on('close', () => {
          clearTimeout(connectTimeout);
          this.onStatusCallback?.('disconnected', '호스트와의 연결이 끊어졌습니다.');
          this.cleanup();
        });

        conn.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(connectTimeout);
            this.onStatusCallback?.('error', '방에 접속할 수 없습니다. 번호를 확인하세요.');
            reject(err);
          }
        });
      });

      this.peer.on('call', (call) => {
        call.answer(this.localStream || undefined);
        this.setupMediaCall(call);
      });

      this.peer.on('error', (err: any) => {
        console.error('Peer guest error:', err);
        if (!settled) {
          settled = true;
          clearTimeout(connectTimeout);
        }
        if (err?.type === 'peer-unavailable') {
          this.onStatusCallback?.('error', '해당 코드의 작전실을 찾을 수 없습니다. 방장이 먼저 방을 개설했는지 확인하세요.');
        } else {
          this.onStatusCallback?.('error', `방 접속 실패: ${err?.type || '네트워크 오류'}`);
        }
        reject(err);
      });
    });
  }

  // 데이터 연결 설정 (호스트 측)
  private setupDataConnection(conn: DataConnection) {
    this.dataConnections.set(conn.peer, conn);

    const handleOpen = () => {
      this.dataConnections.set(conn.peer, conn);

      // 새 참가자에게 현재 플레이어 목록 동기화
      this.sendToPeer(conn.peer, {
        type: 'PLAYER_UPDATE',
        senderId: this.localPlayer!.id,
        senderName: this.localPlayer!.name,
        payload: { players: Array.from(this.players.values()) },
        timestamp: Date.now(),
      });
    };

    if (conn.open) {
      handleOpen();
    } else {
      conn.on('open', handleOpen);
    }

    conn.on('data', (data) => {
      this.handleIncomingData(data);
      // 호스트는 수신한 메시지를 다른 모든 피어에게 릴레이(브로드캐스트)
      if (this.isHost) {
        this.broadcastExcept(data, conn.peer);
      }
    });

    conn.on('close', () => {
      this.dataConnections.delete(conn.peer);
      this.players.delete(conn.peer);
      this.stopRemoteAudio(conn.peer);
      this.mediaCalls.delete(conn.peer);
      if (this.isHost) {
        this.broadcastPlayersList();
        this.broadcast({
          type: 'ROOM_LEAVE',
          senderId: conn.peer,
          senderName: '참가자',
          payload: { peerId: conn.peer },
          timestamp: Date.now(),
        });
      } else {
        this.notifyPlayersUpdate();
      }
    });
  }

  // 수신된 P2P 데이터 처리
  private handleIncomingData(data: any) {
    try {
      const msg: P2PMessage = typeof data === 'string' ? JSON.parse(data) : data;

      if (msg.type === 'ROOM_JOIN' && msg.payload?.player) {
        const joinedPlayer = msg.payload.player as RoomPlayer;
        if (this.isHost && joinedPlayer.role !== 'spectator') {
          this.players.delete(`ai_${joinedPlayer.role}`);
        }
        this.players.set(joinedPlayer.id, joinedPlayer);
        this.notifyPlayersUpdate();
        if (this.isHost) {
          this.broadcastPlayersList();
        }
        if (this.localStream) {
          this.connectVoiceToPeers();
        }
      } else if (msg.type === 'ROOM_LEAVE' && msg.payload?.peerId) {
        const leftId = msg.payload.peerId as string;
        this.players.delete(leftId);
        this.stopRemoteAudio(leftId);
        this.mediaCalls.delete(leftId);
        this.notifyPlayersUpdate();
      } else if (msg.type === 'PLAYER_UPDATE' && msg.payload?.players) {
        this.players.clear();
        (msg.payload.players as RoomPlayer[]).forEach(p => this.players.set(p.id, p));
        if (this.localPlayer && this.players.has(this.localPlayer.id)) {
          this.localPlayer = this.players.get(this.localPlayer.id)!;
        }
        this.notifyPlayersUpdate();
        if (this.localStream) {
          this.connectVoiceToPeers();
        }
      } else if (msg.type === 'ROLE_SELECT' && msg.payload?.peerId && msg.payload?.role) {
        const newRole = msg.payload.role as PlayerRole;
        const player = this.players.get(msg.payload.peerId);
        if (player) {
          player.role = newRole;
          if (this.isHost && newRole !== 'spectator') {
            this.players.delete(`ai_${newRole}`);
          }
          this.notifyPlayersUpdate();
          if (this.isHost) this.broadcastPlayersList();
        }
      } else if ((msg.type === 'START_GAME' || msg.type === 'SYNC_BOARD') && Array.isArray(msg.payload?.players)) {
        this.players.clear();
        (msg.payload.players as RoomPlayer[]).forEach(p => this.players.set(p.id, p));
        if (this.localPlayer && this.players.has(this.localPlayer.id)) {
          this.localPlayer = this.players.get(this.localPlayer.id)!;
        }
        this.notifyPlayersUpdate();
      } else if (msg.type === 'VOICE_SPEAKING') {
        const player = this.players.get(msg.senderId);
        if (player) {
          player.isSpeaking = !!msg.payload?.isSpeaking;
          player.isMuted = !!msg.payload?.isMuted;
          this.notifyPlayersUpdate();
        }
      }

      this.onMessageCallback?.(msg);
    } catch (e) {
      console.error('Error handling incoming P2P data:', e);
    }
  }

  // 미디어 콜 설정 (보이스 스트림)
  private setupMediaCall(call: MediaConnection) {
    this.mediaCalls.set(call.peer, call);

    call.on('stream', (remoteStream) => {
      this.playRemoteAudio(call.peer, remoteStream);
      this.onRemoteStreamCallback?.(call.peer, remoteStream);
    });

    call.on('close', () => {
      this.stopRemoteAudio(call.peer);
      this.mediaCalls.delete(call.peer);
    });
  }

  // 원격 오디오 재생
  private playRemoteAudio(peerId: string, stream: MediaStream) {
    let audio = this.remoteAudioElements.get(peerId);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('data-peer-id', peerId);
      document.body.appendChild(audio);
      this.remoteAudioElements.set(peerId, audio);
    }
    audio.srcObject = stream;
    audio.muted = this.isDeafened;
  }

  private stopRemoteAudio(peerId: string) {
    const audio = this.remoteAudioElements.get(peerId);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      this.remoteAudioElements.delete(peerId);
    }
  }

  // 모든 인간 참가자에게 음성 스트림 연결 (3~4인 이상 다자간 보이스 지원)
  private connectVoiceToPeers() {
    if (!this.peer || !this.localStream) return;
    const targetIds = new Set<string>();
    this.dataConnections.forEach((_conn, peerId) => targetIds.add(peerId));
    this.players.forEach((p) => {
      if (!p.isAi && p.id !== this.localPlayer?.id) {
        targetIds.add(p.id);
      }
    });

    targetIds.forEach((peerId) => {
      if (this.peer && this.localStream && !this.mediaCalls.has(peerId)) {
        try {
          const call = this.peer.call(peerId, this.localStream);
          if (call) {
            this.setupMediaCall(call);
          }
        } catch (e) {
          console.warn('Voice call attempt failed for peer:', peerId, e);
        }
      }
    });
  }

  // 🎙️ 로컬 마이크 켜기 / 보이스 룸 활성화
  public async enableVoice(): Promise<MediaStream | null> {
    try {
      if (this.localStream) return this.localStream;

      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      // 모든 연결된 참가자에게 오디오 call 시도
      this.connectVoiceToPeers();

      // 발언 감지 루프 시작
      this.startSpeechDetection();
      if (this.localPlayer) {
        this.localPlayer.isMuted = false;
        this.notifyPlayersUpdate();
      }

      return this.localStream;
    } catch (e) {
      console.warn('Microphone access denied or error:', e);
      return null;
    }
  }

  // 🎙️ 로컬 마이크 끄기 / 보이스 스트림 종료
  public disableVoice() {
    if (this.speechCheckInterval) {
      clearInterval(this.speechCheckInterval);
      this.speechCheckInterval = null;
    }
    if (this.audioContext) {
      try {
        this.audioContext.close();
      } catch {
        // ignore
      }
      this.audioContext = null;
      this.analyser = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => track.stop());
      this.localStream = null;
    }
    this.mediaCalls.forEach((call) => call.close());
    this.mediaCalls.clear();
    if (this.localPlayer) {
      this.localPlayer.isSpeaking = false;
      this.localPlayer.isMuted = false;
      this.broadcastVoiceStatus(false, false);
      this.notifyPlayersUpdate();
    }
  }

  // 🔇 마이크 음소거 토글
  public toggleMute(): boolean {
    if (!this.localStream) return true;
    const audioTrack = this.localStream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = !audioTrack.enabled;
      const isMuted = !audioTrack.enabled;
      if (this.localPlayer) {
        this.localPlayer.isMuted = isMuted;
        this.localPlayer.isSpeaking = false;
      }
      this.broadcastVoiceStatus(isMuted, false);
      this.notifyPlayersUpdate();
      return isMuted;
    }
    return true;
  }

  // 🔈 스피커(듣기) 음소거 토글
  public toggleDeafen(): boolean {
    this.isDeafened = !this.isDeafened;
    this.remoteAudioElements.forEach(audio => {
      audio.muted = this.isDeafened;
    });
    return this.isDeafened;
  }

  // 발언 감지 (오디오 레벨 분석)
  private startSpeechDetection() {
    if (!this.localStream) return;
    try {
      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const source = this.audioContext.createMediaStreamSource(this.localStream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;
      source.connect(this.analyser);

      const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
      let wasSpeaking = false;

      this.speechCheckInterval = window.setInterval(() => {
        if (!this.analyser || !this.localPlayer || this.localPlayer.isMuted) {
          if (wasSpeaking) {
            wasSpeaking = false;
            this.localPlayer!.isSpeaking = false;
            this.broadcastVoiceStatus(this.localPlayer!.isMuted, false);
            this.notifyPlayersUpdate();
          }
          return;
        }

        this.analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const average = sum / dataArray.length;
        const isSpeaking = average > 18; // 임계값

        if (isSpeaking !== wasSpeaking) {
          wasSpeaking = isSpeaking;
          this.localPlayer.isSpeaking = isSpeaking;
          this.broadcastVoiceStatus(this.localPlayer.isMuted, isSpeaking);
          this.notifyPlayersUpdate();
        }
      }, 150);
    } catch (e) {
      console.warn('Speech detection initialization failed:', e);
    }
  }

  private broadcastVoiceStatus(isMuted: boolean, isSpeaking: boolean) {
    if (!this.localPlayer) return;
    this.sendP2PMessage({
      type: 'VOICE_SPEAKING',
      senderId: this.localPlayer.id,
      senderName: this.localPlayer.name,
      payload: { isMuted, isSpeaking },
      timestamp: Date.now(),
    });
  }

  // 역할 변경
  public selectRole(role: PlayerRole) {
    if (!this.localPlayer) return;
    this.localPlayer.role = role;
    if (this.players.has(this.localPlayer.id)) {
      this.players.get(this.localPlayer.id)!.role = role;
    }
    if (this.isHost && role !== 'spectator') {
      this.players.delete(`ai_${role}`);
      this.broadcastPlayersList();
      return;
    }
    this.notifyPlayersUpdate();

    this.sendP2PMessage({
      type: 'ROLE_SELECT',
      senderId: this.localPlayer.id,
      senderName: this.localPlayer.name,
      payload: { peerId: this.localPlayer.id, role },
      timestamp: Date.now(),
    });
  }

  // 가상 AI 플레이어 토글/추가 (호스트 전용)
  public setAiPlayer(role: PlayerRole, enabled: boolean, aiName: string) {
    if (!this.isHost) return;
    const aiId = `ai_${role}`;
    if (enabled) {
      this.players.set(aiId, {
        id: aiId,
        name: `${aiName} (AI)`,
        role,
        isHost: false,
        isMuted: false,
        isSpeaking: false,
        isAi: true,
      });
    } else {
      this.players.delete(aiId);
    }
    this.broadcastPlayersList();
  }

  // 게임 시작 직전 공석 AI 일괄 배치 및 중복 AI 제거 (단일 브로드캐스트)
  public prepareStandardRolesWithAi(standardRoles: { role: PlayerRole; name: string }[]): RoomPlayer[] {
    if (!this.isHost) return this.getPlayers();
    const currentList = Array.from(this.players.values());
    standardRoles.forEach(({ role, name }) => {
      const aiId = `ai_${role}`;
      const hasHuman = currentList.some(p => p.role === role && !p.isAi);
      const hasAny = currentList.some(p => p.role === role);
      if (!hasAny) {
        this.players.set(aiId, {
          id: aiId,
          name: `${name} (AI)`,
          role,
          isHost: false,
          isMuted: false,
          isSpeaking: false,
          isAi: true,
        });
      } else if (hasHuman) {
        this.players.delete(aiId);
      }
    });
    this.broadcastPlayersList();
    return this.getPlayers();
  }

  // 메시지 전송
  public sendP2PMessage(msg: P2PMessage) {
    const serialized = JSON.stringify(msg);
    if (this.isHost) {
      this.broadcast(serialized);
    } else {
      const hostConn = Array.from(this.dataConnections.values())[0];
      if (hostConn && hostConn.open) {
        hostConn.send(serialized);
      }
    }
  }

  // 특정 피어에게만 메시지 전송 (호스트 -> 중도 참가자 보드 동기화 등)
  public sendToPeer(peerId: string, msg: P2PMessage) {
    const conn = this.dataConnections.get(peerId);
    if (conn && conn.open) {
      conn.send(JSON.stringify(msg));
    }
  }

  // 전체 브로드캐스트
  public broadcast(data: any) {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    this.dataConnections.forEach((conn) => {
      if (conn.open) {
        conn.send(payload);
      }
    });
  }

  private broadcastExcept(data: any, exceptPeerId: string) {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    this.dataConnections.forEach((conn, peerId) => {
      if (peerId !== exceptPeerId && conn.open) {
        conn.send(payload);
      }
    });
  }

  private broadcastPlayersList() {
    this.broadcast({
      type: 'PLAYER_UPDATE',
      senderId: this.localPlayer?.id || 'host',
      senderName: this.localPlayer?.name || 'host',
      payload: { players: Array.from(this.players.values()) },
      timestamp: Date.now(),
    });
    this.notifyPlayersUpdate();
  }

  private notifyPlayersUpdate() {
    this.onPlayersCallback?.(Array.from(this.players.values()));
  }

  public getLocalPlayer(): RoomPlayer | null {
    return this.localPlayer;
  }

  public getPlayers(): RoomPlayer[] {
    return Array.from(this.players.values());
  }

  public getRoomId(): string {
    return this.roomId;
  }

  public getIsHost(): boolean {
    return this.isHost;
  }

  // 정리
  public cleanup() {
    if (this.speechCheckInterval) {
      clearInterval(this.speechCheckInterval);
      this.speechCheckInterval = null;
    }
    if (this.audioContext) {
      try { this.audioContext.close(); } catch {}
      this.audioContext = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => track.stop());
      this.localStream = null;
    }
    this.remoteAudioElements.forEach(audio => audio.remove());
    this.remoteAudioElements.clear();

    this.dataConnections.forEach(conn => conn.close());
    this.dataConnections.clear();
    this.mediaCalls.forEach(call => call.close());
    this.mediaCalls.clear();

    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
    this.players.clear();
    this.localPlayer = null;
    this.roomId = '';
    this.isHost = false;
  }
}

export const p2pManager = new P2PVoiceManager();
