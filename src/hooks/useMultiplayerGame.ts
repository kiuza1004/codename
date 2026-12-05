import { useState, useEffect, useCallback, useRef } from 'react';
import { RoomPlayer, PlayerRole, P2PMessage } from '../types/multiplayer';
import { CardItem, Difficulty, Hint, GameMode, TeamColor, TurnPhase } from '../types/game';
import { p2pManager } from '../utils/p2p';

interface UseMultiplayerGameProps {
  onSyncReceivedBoard?: (
    cards: CardItem[],
    mode: GameMode,
    turn: TurnPhase,
    hint: Hint | null,
    startingTeam?: TeamColor,
    difficulty?: Difficulty,
    hintHistory?: Hint[],
    guessesLeft?: number
  ) => void;
  onRemoteCardPick?: (cardId: number, pickerName: string) => void;
  onRemoteTargetCard?: (cardId: number | null) => void;
  onRemoteHintSubmit?: (hint: Hint, team?: TeamColor) => void;
  onRemotePassTurn?: (byName: string) => void;
  onRemoteRestartToLobby?: () => void;
  onPeerJoined?: (peerId: string) => void;
}

export const useMultiplayerGame = ({
  onSyncReceivedBoard,
  onRemoteCardPick,
  onRemoteTargetCard,
  onRemoteHintSubmit,
  onRemotePassTurn,
  onRemoteRestartToLobby,
  onPeerJoined,
}: UseMultiplayerGameProps = {}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMultiplayerActive, setIsMultiplayerActive] = useState(false);
  const [roomId, setRoomId] = useState('');
  const [roomGameMode, setRoomGameMode] = useState<GameMode>('word');
  const [roomDifficulty, setRoomDifficulty] = useState<Difficulty>('normal');
  const [isHost, setIsHost] = useState(false);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [localPlayer, setLocalPlayer] = useState<RoomPlayer | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<string>('');
  const [isConnected, setIsConnected] = useState(false);

  // 음성 통화 상태
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);

  // 콜백 레퍼런스 유지
  const callbacksRef = useRef({
    onSyncReceivedBoard,
    onRemoteCardPick,
    onRemoteTargetCard,
    onRemoteHintSubmit,
    onRemotePassTurn,
    onRemoteRestartToLobby,
    onPeerJoined,
  });
  callbacksRef.current = {
    onSyncReceivedBoard,
    onRemoteCardPick,
    onRemoteTargetCard,
    onRemoteHintSubmit,
    onRemotePassTurn,
    onRemoteRestartToLobby,
    onPeerJoined,
  };

  // P2P 매니저 콜백 초기화
  useEffect(() => {
    p2pManager.initCallbacks(
      (msg: P2PMessage) => {
        handleIncomingMessage(msg);
      },
      (status, errorMsg) => {
        if (status === 'connected') {
          setIsConnected(true);
          setConnectionStatus('작전실 연결 완료');
        } else if (status === 'connecting') {
          setIsConnected(false);
          setConnectionStatus('작전실 연결 시도 중...');
        } else if (status === 'error') {
          setIsConnected(false);
          setConnectionStatus(errorMsg || '연결 오류 발생');
        } else if (status === 'disconnected') {
          setIsConnected(false);
          setIsMultiplayerActive(false);
          setIsHost(false);
          setPlayers([]);
          setLocalPlayer(null);
          setIsVoiceActive(false);
          setIsMuted(false);
          setConnectionStatus(errorMsg || '작전실 연결 종료');
          callbacksRef.current.onRemoteRestartToLobby?.();
        }
      },
      (updatedPlayers) => {
        setPlayers([...updatedPlayers]);
        setLocalPlayer(p2pManager.getLocalPlayer());
      }
    );

    // URL 쿼리에 room=XXXX 가 있으면 자동으로 참가 창 띄우기
    const urlParams = new URLSearchParams(window.location.search);
    const queryRoom = urlParams.get('room');
    if (queryRoom) {
      setRoomId(queryRoom.toUpperCase());
      setIsModalOpen(true);
    }

    return () => {
      p2pManager.cleanup();
    };
  }, []);

  // 수신된 P2P 메시지 처리
  const handleIncomingMessage = useCallback((msg: P2PMessage) => {
    switch (msg.type) {
      case 'ROOM_JOIN':
        if (msg.senderId) {
          callbacksRef.current.onPeerJoined?.(msg.senderId);
        }
        break;

      case 'ROOM_SETTINGS':
        if (msg.payload?.mode) {
          setRoomGameMode(msg.payload.mode);
        }
        if (msg.payload?.difficulty) {
          setRoomDifficulty(msg.payload.difficulty);
        }
        break;

      case 'START_GAME':
      case 'SYNC_BOARD':
        if (msg.payload?.cards) {
          const syncedMode: GameMode = msg.payload.mode || 'word';
          const syncedDiff: Difficulty = msg.payload.difficulty || 'normal';
          setRoomGameMode(syncedMode);
          setRoomDifficulty(syncedDiff);
          setIsMultiplayerActive(true);
          setIsModalOpen(false);
          callbacksRef.current.onSyncReceivedBoard?.(
            msg.payload.cards,
            syncedMode,
            msg.payload.turn || 'spymaster_thinking',
            msg.payload.hint || null,
            msg.payload.startingTeam,
            syncedDiff,
            msg.payload.hintHistory,
            msg.payload.guessesLeft
          );
        }
        break;

      case 'TARGET_CARD':
        callbacksRef.current.onRemoteTargetCard?.(
          typeof msg.payload?.cardId === 'number' ? msg.payload.cardId : null
        );
        break;

      case 'PICK_CARD':
        if (typeof msg.payload?.cardId === 'number') {
          callbacksRef.current.onRemoteCardPick?.(msg.payload.cardId, msg.senderName);
        }
        break;

      case 'SUBMIT_HINT':
        if (msg.payload?.hint) {
          callbacksRef.current.onRemoteHintSubmit?.(msg.payload.hint, msg.payload.team);
        }
        break;

      case 'PASS_TURN':
        callbacksRef.current.onRemotePassTurn?.(msg.senderName);
        break;

      case 'RESTART_GAME':
        setIsMultiplayerActive(false);
        setIsModalOpen(true);
        callbacksRef.current.onRemoteRestartToLobby?.();
        break;

      default:
        break;
    }
  }, []);

  // 방 만들기
  const createRoom = async (newRoomId: string, playerName: string, mode: GameMode = 'word') => {
    try {
      setConnectionStatus('방 생성 중...');
      const createdId = await p2pManager.createRoom(newRoomId, playerName, 'red_spymaster');
      setRoomId(createdId);
      setRoomGameMode(mode);
      setRoomDifficulty('normal');
      setIsHost(true);
      setLocalPlayer(p2pManager.getLocalPlayer());
    } catch (e: any) {
      console.error(e);
    }
  };

  // 방 참가하기
  const joinRoom = async (targetRoomId: string, playerName: string) => {
    try {
      setConnectionStatus('방 참가 시도 중...');
      await p2pManager.joinRoom(targetRoomId, playerName, 'red_operative');
      setRoomId(targetRoomId);
      setIsHost(false);
      setLocalPlayer(p2pManager.getLocalPlayer());
    } catch (e: any) {
      console.error(e);
    }
  };

  // 방 나가기 (연결 완전 종료 및 1인 모드 복귀)
  const leaveRoom = useCallback(() => {
    p2pManager.cleanup();
    setIsMultiplayerActive(false);
    setIsConnected(false);
    setIsHost(false);
    setRoomId('');
    setPlayers([]);
    setLocalPlayer(null);
    setIsVoiceActive(false);
    setIsMuted(false);
    setIsDeafened(false);
    setConnectionStatus('');
    setIsModalOpen(false);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore
    }
    callbacksRef.current.onRemoteRestartToLobby?.();
  }, []);

  // 방 작전 설정 변경 및 동기화 (호스트 전용)
  const updateRoomSettings = useCallback((mode: GameMode, difficulty: Difficulty) => {
    setRoomGameMode(mode);
    setRoomDifficulty(difficulty);
    if (p2pManager.getIsHost()) {
      const sender = p2pManager.getLocalPlayer();
      p2pManager.sendP2PMessage({
        type: 'ROOM_SETTINGS',
        senderId: sender?.id || 'host',
        senderName: sender?.name || '호스트',
        payload: { mode, difficulty },
        timestamp: Date.now(),
      });
    }
  }, []);

  // 역할 선택
  const selectRole = (role: PlayerRole) => {
    p2pManager.selectRole(role);
    setLocalPlayer(p2pManager.getLocalPlayer());
  };

  // AI 봇 채우기 토글
  const toggleAiFill = (role: PlayerRole, enabled: boolean) => {
    const aiNames: Record<PlayerRole, string> = {
      red_spymaster: '알파-레드 팀장',
      red_operative: '에이전트 섀도우',
      blue_spymaster: '오메가-블루 팀장',
      blue_operative: '에이전트 고스트',
      spectator: 'AI 관전자',
    };
    p2pManager.setAiPlayer(role, enabled, aiNames[role]);
  };

  // 음성 채팅 켜기 / 끄기
  const toggleVoice = async () => {
    if (!isVoiceActive) {
      const stream = await p2pManager.enableVoice();
      if (stream) {
        setIsVoiceActive(true);
        setIsMuted(false);
      }
    } else {
      p2pManager.disableVoice();
      setIsVoiceActive(false);
      setIsMuted(false);
    }
  };

  // 마이크 음소거 토글
  const toggleMute = () => {
    const muted = p2pManager.toggleMute();
    setIsMuted(muted);
  };

  // 스피커 음소거 토글
  const toggleDeafen = () => {
    const deafened = p2pManager.toggleDeafen();
    setIsDeafened(deafened);
  };

  // 게임 시작 브로드캐스트 (호스트 - 최종 참가자/AI 명단과 카드 배열을 단일 패킷으로 원자적 전송)
  const broadcastStartGame = useCallback((
    cards: CardItem[],
    mode: GameMode,
    turn: TurnPhase,
    startingTeam: TeamColor = 'red',
    difficulty: Difficulty = 'normal',
    finalPlayers?: RoomPlayer[]
  ) => {
    const sender = p2pManager.getLocalPlayer();
    const syncedPlayers = finalPlayers || p2pManager.getPlayers();
    p2pManager.sendP2PMessage({
      type: 'START_GAME',
      senderId: sender?.id || 'host',
      senderName: sender?.name || '호스트',
      payload: { cards, mode, turn, startingTeam, difficulty, players: syncedPlayers },
      timestamp: Date.now(),
    });
    setIsMultiplayerActive(true);
    setIsModalOpen(false);
  }, []);

  // 중도 참가자 대상 현재 보드 동기화 (호스트)
  const syncBoardToPeer = useCallback((
    peerId: string,
    cards: CardItem[],
    mode: GameMode,
    turn: TurnPhase,
    hint: Hint | null,
    startingTeam: TeamColor = 'red',
    difficulty: Difficulty = 'normal',
    hintHistory: Hint[] = []
  ) => {
    const sender = p2pManager.getLocalPlayer();
    p2pManager.sendToPeer(peerId, {
      type: 'SYNC_BOARD',
      senderId: sender?.id || 'host',
      senderName: sender?.name || '호스트',
      payload: { cards, mode, turn, hint, startingTeam, difficulty, hintHistory },
      timestamp: Date.now(),
    });
  }, []);

  // AI 요원 조준 카드 하이라이트 브로드캐스트 (호스트)
  const broadcastTargetCard = useCallback((cardId: number | null) => {
    const sender = p2pManager.getLocalPlayer();
    p2pManager.sendP2PMessage({
      type: 'TARGET_CARD',
      senderId: sender?.id || 'host',
      senderName: sender?.name || '호스트',
      payload: { cardId },
      timestamp: Date.now(),
    });
  }, []);

  // 카드 클릭 브로드캐스트
  const broadcastCardPick = useCallback((cardId: number) => {
    const sender = p2pManager.getLocalPlayer();
    p2pManager.sendP2PMessage({
      type: 'PICK_CARD',
      senderId: sender?.id || 'agent',
      senderName: sender?.name || '요원',
      payload: { cardId },
      timestamp: Date.now(),
    });
  }, []);

  // 팀장 힌트 제출 브로드캐스트
  const broadcastHint = useCallback((hint: Hint, team?: TeamColor) => {
    const sender = p2pManager.getLocalPlayer();
    p2pManager.sendP2PMessage({
      type: 'SUBMIT_HINT',
      senderId: sender?.id || 'spymaster',
      senderName: sender?.name || '팀장',
      payload: { hint, team },
      timestamp: Date.now(),
    });
  }, []);

  // 턴 패스 브로드캐스트
  const broadcastPassTurn = useCallback(() => {
    const sender = p2pManager.getLocalPlayer();
    p2pManager.sendP2PMessage({
      type: 'PASS_TURN',
      senderId: sender?.id || 'agent',
      senderName: sender?.name || '요원',
      payload: {},
      timestamp: Date.now(),
    });
  }, []);

  // 게임 종료 후 대기실 일괄 복귀 브로드캐스트 (호스트)
  const broadcastRestartToLobby = useCallback(() => {
    const sender = p2pManager.getLocalPlayer();
    p2pManager.sendP2PMessage({
      type: 'RESTART_GAME',
      senderId: sender?.id || 'host',
      senderName: sender?.name || '호스트',
      payload: {},
      timestamp: Date.now(),
    });
    setIsMultiplayerActive(false);
    setIsModalOpen(true);
  }, []);

  return {
    isModalOpen,
    setIsModalOpen,
    isMultiplayerActive,
    setIsMultiplayerActive,
    roomId,
    roomGameMode,
    roomDifficulty,
    isHost,
    players,
    localPlayer,
    isConnected,
    connectionStatus,
    isVoiceActive,
    isMuted,
    isDeafened,
    createRoom,
    joinRoom,
    leaveRoom,
    updateRoomSettings,
    selectRole,
    toggleAiFill,
    toggleVoice,
    toggleMute,
    toggleDeafen,
    broadcastStartGame,
    syncBoardToPeer,
    broadcastTargetCard,
    broadcastCardPick,
    broadcastHint,
    broadcastPassTurn,
    broadcastRestartToLobby,
  };
};
