import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useCodenames } from './hooks/useCodenames';
import { useMultiplayerGame } from './hooks/useMultiplayerGame';
import { Header } from './components/Header';
import { SpymasterPanel } from './components/SpymasterPanel';
import { CardGrid } from './components/CardGrid';
import { ActionControls } from './components/ActionControls';
import { SetupModal } from './components/SetupModal';
import { GameOverModal } from './components/GameOverModal';
import { RuleModal } from './components/RuleModal';
import { MultiplayerModal } from './components/MultiplayerModal';
import { VoiceChatBar } from './components/VoiceChatBar';
import { ArchiveModal } from './components/ArchiveModal';
import { SpymasterInputBar } from './components/SpymasterInputBar';
import { archiveManager } from './utils/archive';
import { p2pManager } from './utils/p2p';
import { deduceBestCards } from './utils/operativeAi';
import { generateSpymasterHint } from './utils/spymasterAi';
import { APP_VERSION } from './constants/version';
import { Difficulty, GameMode, Hint, TeamColor } from './types/game';
import { PlayerRole } from './types/multiplayer';

export const App: React.FC = () => {
  const {
    phase,
    gameMode,
    difficulty,
    playerTeam,
    activeTeam,
    assassinTeam,
    cards,
    turn,
    currentHint,
    hintHistory,
    guessesLeft,
    statusMessage,
    setStatusMessage,
    targetingCardId,
    setTargetingCardId,
    winner,
    isShuffling,
    playerRemaining,
    opponentRemaining,
    redRemaining,
    blueRemaining,
    stats,
    combo,
    career,
    soundEnabled,
    setSoundEnabled,
    ttsEnabled,
    setTtsEnabled,
    isListening,
    voiceError,
    startGame,
    selectCard,
    selectCardByWord,
    toggleMarkCard,
    clearAllMarks,
    passTurn,
    toggleVoiceInput,
    resetToSetup,
    syncBoardState,
    applySpymasterHint,
    getAiSuggestedHint,
    setIsHumanSpymaster,
    setViewerTeamContext,
  } = useCodenames();

  const [showRules, setShowRules] = useState(false);
  const [showArchiveModal, setShowArchiveModal] = useState(false);

  // 🌐 멀티플레이 P2P 및 보이스 통신 훅 연결
  const {
    isModalOpen: isMultiplayerModalOpen,
    setIsModalOpen: setIsMultiplayerModalOpen,
    isMultiplayerActive,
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
    broadcastTargetCard,
    broadcastCardPick,
    broadcastHint,
    broadcastPassTurn,
    broadcastRestartToLobby,
  } = useMultiplayerGame({
    onSyncReceivedBoard: (receivedCards, mode, initialTurn, initialHint, startingTeam, syncedDiff, syncedHistory, syncedGuesses) => {
      syncBoardState(receivedCards, mode, initialTurn, initialHint, startingTeam, syncedDiff, syncedHistory, syncedGuesses);
    },
    onRemoteCardPick: (cardId) => {
      selectCard(cardId);
    },
    onRemoteTargetCard: (cardId) => {
      setTargetingCardId(cardId);
    },
    onRemoteHintSubmit: (hint, team) => {
      applySpymasterHint(hint, team);
    },
    onRemotePassTurn: () => {
      passTurn();
    },
    onRemoteRestartToLobby: () => {
      resetToSetup();
    },
    onPeerJoined: (peerId) => {
      if (!p2pManager.getIsHost()) return;
      const sender = p2pManager.getLocalPlayer();
      p2pManager.sendToPeer(peerId, {
        type: 'ROOM_SETTINGS',
        senderId: sender?.id || 'host',
        senderName: sender?.name || '호스트',
        payload: { mode: roomGameMode, difficulty: roomDifficulty },
        timestamp: Date.now(),
      });
      if (phase === 'playing' && cards.length > 0) {
        p2pManager.sendToPeer(peerId, {
          type: 'SYNC_BOARD',
          senderId: sender?.id || 'host',
          senderName: sender?.name || '호스트',
          payload: {
            cards,
            mode: gameMode,
            turn,
            hint: currentHint,
            startingTeam: activeTeam,
            difficulty,
            hintHistory,
            guessesLeft,
          },
          timestamp: Date.now(),
        });
      }
    },
  });

  // 🕵️‍♂️ 로컬 참가자 역할 및 소속 팀 판별
  const myRole: PlayerRole | null = isMultiplayerActive ? (localPlayer?.role || 'spectator') : null;
  const isSpectator = isMultiplayerActive && myRole === 'spectator';

  const viewerTeam: TeamColor | null = !isMultiplayerActive
    ? playerTeam
    : myRole?.startsWith('blue')
    ? 'blue'
    : myRole?.startsWith('red')
    ? 'red'
    : null;
  const displayTeam: TeamColor = viewerTeam || 'red';

  useEffect(() => {
    setViewerTeamContext(viewerTeam);
  }, [viewerTeam, setViewerTeamContext]);

  const isSpymasterRole = isMultiplayerActive && (
    myRole === 'red_spymaster' ||
    myRole === 'blue_spymaster' ||
    myRole === 'spectator'
  );

  const isHumanSpymasterRole = isMultiplayerActive && (
    myRole === 'red_spymaster' || myRole === 'blue_spymaster'
  );

  const currentSpymasterRole: PlayerRole = activeTeam === 'red' ? 'red_spymaster' : 'blue_spymaster';
  const currentOperativeRole: PlayerRole = activeTeam === 'red' ? 'red_operative' : 'blue_operative';

  const isMySpymasterTurn = isMultiplayerActive &&
    phase === 'playing' &&
    turn === 'spymaster_thinking' &&
    myRole === currentSpymasterRole;

  useEffect(() => {
    setIsHumanSpymaster(isHumanSpymasterRole);
  }, [isHumanSpymasterRole, setIsHumanSpymaster]);

  // 요원 행동 권한: 솔로는 내 턴, 멀티는 현재 진행 팀의 현장 요원에게만 허용
  const isPlayerActionAllowed = !isMultiplayerActive
    ? (phase === 'playing' && turn === 'player_turn' && guessesLeft > 0)
    : (phase === 'playing' && turn === 'player_turn' && guessesLeft > 0 && myRole === currentOperativeRole);

  // 카드 선택 핸들러 (클릭·텍스트·빠른칩·음성 공통 브로드캐스트)
  const handleSelectCard = useCallback((cardId: number) => {
    selectCard(cardId);
    if (isMultiplayerActive) {
      broadcastCardPick(cardId);
    }
  }, [selectCard, isMultiplayerActive, broadcastCardPick]);

  const handleSelectCardByWord = useCallback((word: string) => {
    return selectCardByWord(word, handleSelectCard);
  }, [selectCardByWord, handleSelectCard]);

  const handleToggleVoiceInput = useCallback(() => {
    toggleVoiceInput(handleSelectCard);
  }, [toggleVoiceInput, handleSelectCard]);

  // 턴 패스 핸들러
  const handlePassTurn = useCallback(() => {
    passTurn();
    if (isMultiplayerActive) {
      broadcastPassTurn();
    }
  }, [passTurn, isMultiplayerActive, broadcastPassTurn]);

  // 🤖 멀티플레이 AI 팀장 & AI 요원 오케스트레이션 (호스트 단독 연산 후 전원 브로드캐스트 -> 100% 동일 상태 유지)
  const isCurrentSpymasterHuman = isMultiplayerActive && players.some(
    p => p.role === currentSpymasterRole && !p.isAi
  );
  const isCurrentOperativeHuman = isMultiplayerActive && players.some(
    p => p.role === currentOperativeRole && !p.isAi
  );

  const aiSpymasterStepRef = useRef<string | null>(null);
  const aiSpymasterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiActiveStepRef = useRef<string | null>(null);
  const aiTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearAiTimers = useCallback(() => {
    if (aiSpymasterTimerRef.current) {
      clearTimeout(aiSpymasterTimerRef.current);
      aiSpymasterTimerRef.current = null;
    }
    aiTimersRef.current.forEach(t => clearTimeout(t));
    aiTimersRef.current = [];
    aiSpymasterStepRef.current = null;
    aiActiveStepRef.current = null;
  }, []);

  // [멀티플레이 1단계]: 팀장 턴 제어 (인간 팀장 입력 대기 vs 호스트 전담 AI 팀장 힌트 생성)
  useEffect(() => {
    if (!isMultiplayerActive || phase !== 'playing' || turn !== 'spymaster_thinking') {
      if (aiSpymasterTimerRef.current) {
        clearTimeout(aiSpymasterTimerRef.current);
        aiSpymasterTimerRef.current = null;
      }
      aiSpymasterStepRef.current = null;
      return;
    }

    const activeLabel = activeTeam === 'red' ? 'RED' : 'BLUE';

    if (isCurrentSpymasterHuman) {
      if (aiSpymasterTimerRef.current) {
        clearTimeout(aiSpymasterTimerRef.current);
        aiSpymasterTimerRef.current = null;
      }
      aiSpymasterStepRef.current = null;
      if (myRole === currentSpymasterRole) {
        setStatusMessage('팀장 작전 지령실: 암호 힌트와 목표 카드 수를 입력하고 [지령 전송]을 누르십시오.');
      } else {
        setStatusMessage(`${activeLabel} 팀장이 전술 키카드를 분석하여 암호 지령을 작성 중입니다...`);
      }
      return;
    }

    // 공석/AI 팀장인 경우: 게스트는 호스트의 브로드캐스트를 대기하고, 호스트만 힌트를 생성하여 전파
    setStatusMessage(`${activeLabel} 팀장 AI가 최적의 시맨틱 힌트를 도출하고 있습니다...`);
    if (!isHost) return;

    const unrevealedCount = cards.filter(c => !c.revealed).length;
    if (unrevealedCount === 0) return;

    const spymasterKey = `${cards[0]?.word || ''}_${activeTeam}_${stats.turnsTaken}_${hintHistory.length}_${unrevealedCount}`;
    if (aiSpymasterStepRef.current === spymasterKey) return;
    aiSpymasterStepRef.current = spymasterKey;

    if (aiSpymasterTimerRef.current) {
      clearTimeout(aiSpymasterTimerRef.current);
    }

    aiSpymasterTimerRef.current = setTimeout(() => {
      aiSpymasterTimerRef.current = null;
      const usedWords = hintHistory.map(h => h.word);
      const aiHint = generateSpymasterHint(cards, activeTeam, roomDifficulty, usedWords);
      const hintWithTurn: Hint = { ...aiHint, turnNumber: hintHistory.length + 1 };
      applySpymasterHint(hintWithTurn, activeTeam);
      broadcastHint(hintWithTurn, activeTeam);
    }, 900);
  }, [
    isMultiplayerActive,
    phase,
    turn,
    activeTeam,
    isCurrentSpymasterHuman,
    myRole,
    currentSpymasterRole,
    isHost,
    cards,
    stats.turnsTaken,
    hintHistory,
    roomDifficulty,
    applySpymasterHint,
    broadcastHint,
    setStatusMessage,
  ]);

  // [멀티플레이 2단계]: 현장 요원 턴 제어 (인간 요원 조작 대기 vs 호스트 전담 AI 요원 추리/지목)
  useEffect(() => {
    if (!isMultiplayerActive || isCurrentOperativeHuman || phase !== 'playing' || turn !== 'player_turn' || guessesLeft <= 0) {
      aiTimersRef.current.forEach(t => clearTimeout(t));
      aiTimersRef.current = [];
      aiActiveStepRef.current = null;
      if (isCurrentOperativeHuman && phase === 'playing' && turn === 'player_turn') {
        setTargetingCardId(null);
      }
      return;
    }

    const activeLabel = activeTeam === 'red' ? 'RED' : 'BLUE';
    const unrevealedCards = cards.filter(c => !c.revealed);
    if (unrevealedCards.length === 0) return;

    setStatusMessage(`${activeLabel} AI 요원이 팀장의 지령 "${currentHint?.word || ''}"을(를) 추리 분석 중입니다...`);

    // 호스트만 AI 요원 추리를 실행하고 조준/지목 결과를 모든 참가자에게 브로드캐스트
    if (!isHost) return;

    const stepKey = `${cards[0]?.word || ''}_${activeTeam}_${turn}_${guessesLeft}_${currentHint?.word || 'none'}_${unrevealedCards.length}`;
    if (aiActiveStepRef.current === stepKey) {
      return;
    }
    aiActiveStepRef.current = stepKey;
    aiTimersRef.current.forEach(t => clearTimeout(t));
    aiTimersRef.current = [];

    const t1 = setTimeout(() => {
      const currentBoard = cards.filter(c => !c.revealed);
      if (currentBoard.length === 0) return;

      const deductions = deduceBestCards(currentHint?.word || '', currentBoard, roomDifficulty);
      if (deductions.length === 0) return;

      const topPick = deductions[0];
      const isBonusGuess = guessesLeft === 1;

      // 연관도가 낮거나 목표 장수를 이미 모두 채운 보너스(+1) 기회에서 확신이 낮으면 안전하게 턴 종료
      if (topPick.score < 22 || (isBonusGuess && topPick.score < 65)) {
        setStatusMessage(
          isBonusGuess
            ? `${activeLabel} AI 요원이 목표 수량을 확보하여 안전하게 턴을 종료합니다.`
            : `${activeLabel} AI 요원: "${currentHint?.word}"와(과) 연관된 유력한 카드가 없어 안전하게 턴을 종료합니다.`
        );
        const tPass = setTimeout(() => {
          aiActiveStepRef.current = null;
          handlePassTurn();
        }, 1000);
        aiTimersRef.current.push(tPass);
        return;
      }

      const chosenCard = topPick.card;

      // 목표 카드 조준 브로드캐스트 (전원 화면에 1.2초간 네온 링 표시)
      setTargetingCardId(chosenCard.id);
      broadcastTargetCard(chosenCard.id);
      setStatusMessage(`${activeLabel} AI 요원 추리: ${topPick.reason} [${chosenCard.word}] 카드를 지목합니다!`);

      // 1.2초 후 카드 확정 지목 및 동기화!
      const t2 = setTimeout(() => {
        setTargetingCardId(null);
        broadcastTargetCard(null);
        aiActiveStepRef.current = null;
        handleSelectCard(chosenCard.id);
      }, 1200);
      aiTimersRef.current.push(t2);
    }, 1200);
    aiTimersRef.current.push(t1);
  }, [
    isMultiplayerActive,
    isCurrentOperativeHuman,
    isHost,
    phase,
    turn,
    guessesLeft,
    cards,
    activeTeam,
    currentHint,
    roomDifficulty,
    handleSelectCard,
    handlePassTurn,
    broadcastTargetCard,
    setTargetingCardId,
    setStatusMessage,
  ]);

  // 멀티플레이 호스트의 게임 시작 (공석인 자리는 자동으로 AI 플레이어로 채워서 원자적 패킷으로 전송)
  const handleHostStartGame = () => {
    clearAiTimers();
    const standardRoles: { role: PlayerRole; name: string }[] = [
      { role: 'red_spymaster', name: '알파 (RED 팀장)' },
      { role: 'red_operative', name: '브라보 (RED 요원)' },
      { role: 'blue_spymaster', name: '찰리 (BLUE 팀장)' },
      { role: 'blue_operative', name: '델타 (BLUE 요원)' },
    ];
    const finalPlayers = p2pManager.prepareStandardRolesWithAi(standardRoles);

    const startingTeam: TeamColor = 'red';
    const generatedCards = startGame(roomDifficulty, startingTeam, roomGameMode, {
      immediate: true,
      isMultiplayer: true,
    });
    broadcastStartGame(generatedCards, roomGameMode, 'spymaster_thinking', startingTeam, roomDifficulty, finalPlayers);
  };

  // 1인 솔로 시작 핸들러 (멀티 방에 연결되어 있던 상태라면 깔끔하게 연결 해제 후 시작)
  const handleSoloStartGame = useCallback((selectedDiff: Difficulty, selectedTeam: TeamColor, selectedMode: GameMode) => {
    if (isConnected) {
      leaveRoom();
    }
    startGame(selectedDiff, selectedTeam, selectedMode);
  }, [isConnected, leaveRoom, startGame]);

  // 새 게임 / 재시작 핸들러 (멀티플레이 시 대기실 복귀, 솔로 시 설정 모달 복귀)
  const handleResetOrRestart = useCallback(() => {
    clearAiTimers();
    if (isConnected) {
      if (isHost) {
        resetToSetup();
        broadcastRestartToLobby();
      } else {
        setIsMultiplayerModalOpen(true);
      }
      return;
    }
    resetToSetup();
  }, [clearAiTimers, isConnected, isHost, resetToSetup, broadcastRestartToLobby, setIsMultiplayerModalOpen]);

  // 팀장의 직접 힌트 전송 (키카드를 모르는 AI 요원이 시맨틱 추리를 하도록 힌트 객체 구성)
  const handleSubmitSpymasterHint = (word: string, count: number) => {
    const activeDiff = isMultiplayerActive ? roomDifficulty : difficulty;
    const deductions = deduceBestCards(word, cards.filter(c => !c.revealed), activeDiff);
    const estimatedTargets = deductions.slice(0, count).map(d => d.card.word);
    const hintTeam: TeamColor = isMultiplayerActive ? activeTeam : playerTeam;

    const newHint: Hint = {
      word,
      count,
      targetWords: estimatedTargets,
      turnNumber: hintHistory.length + 1,
      confidence: 90,
      safetyLevel: 'SAFE',
      explanation: `${hintTeam.toUpperCase()} 팀장이 "${word}" (${count}장) 지령을 내렸습니다.`,
    };
    applySpymasterHint(newHint, hintTeam);
    if (isMultiplayerActive) {
      broadcastHint(newHint, hintTeam);
    }
  };

  // 📜 게임 종료 시 작전 보관소(Archive) 자동 저장
  const hasSavedArchive = React.useRef<string | null>(null);
  useEffect(() => {
    if (phase === 'gameover' && winner && hasSavedArchive.current !== `${winner}_${cards[0]?.word}_${hintHistory.length}`) {
      hasSavedArchive.current = `${winner}_${cards[0]?.word}_${hintHistory.length}`;
      const outcomeLabel = winner === 'assassin_loss'
        ? '암살자 피격 실패'
        : assassinTeam
        ? `${winner.toUpperCase()} 팀 승리 (${assassinTeam.toUpperCase()} 암살자 피격)`
        : `${winner.toUpperCase()} 팀 승리`;

      archiveManager.saveArchive({
        title: `${gameMode === 'picture' ? '5×4 그림' : '5×5 낱말'} 작전 (${outcomeLabel})`,
        date: new Date().toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
        mode: gameMode,
        winner: winner === 'assassin_loss' ? 'assassin' : winner,
        playerTeam: displayTeam,
        isMultiplayer: isMultiplayerActive,
        players: isMultiplayerActive
          ? players.map(p => ({ name: p.name, role: p.role, isAi: p.isAi }))
          : [
              { name: '현장 요원 (플레이어)', role: playerTeam === 'red' ? 'red_operative' : 'blue_operative' },
              { name: '스파이마스터 AI', role: playerTeam === 'red' ? 'red_spymaster' : 'blue_spymaster', isAi: true },
            ],
        cards,
        hintHistory,
        actionLogs: [],
        totalTurns: stats.turnsTaken || hintHistory.length,
      });
    }
  }, [phase, winner, assassinTeam, gameMode, displayTeam, playerTeam, isMultiplayerActive, players, cards, hintHistory, stats]);

  const unrevealedBoardWords = cards.filter(c => !c.revealed).map(c => c.word);
  const mySpymasterTeam: TeamColor = myRole === 'blue_spymaster' ? 'blue' : 'red';

  return (
    <div className="min-h-screen bg-[#0b0e14] text-slate-100 flex flex-col justify-between selection:bg-cyan-500 selection:text-white font-spy">
      {/* 상단 기밀 HUD 헤더 (다단 반응형 + 멀티플레이 & 작전 복기 버튼) */}
      <Header
        playerTeam={displayTeam}
        difficulty={isMultiplayerActive ? roomDifficulty : difficulty}
        gameMode={gameMode}
        playerRemaining={playerRemaining}
        opponentRemaining={opponentRemaining}
        redCount={redRemaining}
        blueCount={blueRemaining}
        isSpectator={isSpectator}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(!soundEnabled)}
        ttsEnabled={ttsEnabled}
        onToggleTts={() => setTtsEnabled(!ttsEnabled)}
        onOpenRules={() => setShowRules(true)}
        onReset={handleResetOrRestart}
        career={career}
        onOpenMultiplayer={() => setIsMultiplayerModalOpen(true)}
        onOpenArchive={() => setShowArchiveModal(true)}
        isMultiplayerActive={isMultiplayerActive || isConnected}
      />

      {/* 🎙️ 실시간 보이스 통화 바 (멀티플레이 방 연결 시 전원 동시 음성 통화) */}
      {(isMultiplayerActive || isConnected) && (
        <VoiceChatBar
          players={players}
          localPlayer={localPlayer}
          isVoiceActive={isVoiceActive}
          onToggleVoice={toggleVoice}
          onToggleMute={toggleMute}
          onToggleDeafen={toggleDeafen}
          isMuted={isMuted}
          isDeafened={isDeafened}
          roomId={roomId}
        />
      )}

      {/* 메인 작전 구역 (상단 힌트 - 중앙 카드 - 하단 지목 한 화면 정렬) */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-2 sm:px-3 py-1 sm:py-2 flex flex-col justify-start gap-1 sm:gap-1.5">
        {/* 🤖 [팀장 힌트 본부] 3줄 컴팩트 (암호단어, 목표수량, 남은기회, 턴종료, AI브리핑) */}
        <SpymasterPanel
          currentHint={currentHint}
          hintHistory={hintHistory}
          turn={turn}
          playerTeam={displayTeam}
          activeTeamOverride={isMultiplayerActive ? activeTeam : undefined}
          viewerTeam={isMultiplayerActive ? viewerTeam : undefined}
          statusMessage={statusMessage}
          combo={combo}
          guessesLeft={guessesLeft}
          onPassTurn={handlePassTurn}
          canPassTurn={isPlayerActionAllowed}
        />

        {/* 🃏 [카드판] 팀장힌트 바로 아래 위치 (5열 정밀 슬림 피팅) */}
        <CardGrid
          cards={cards}
          onSelectCard={handleSelectCard}
          onToggleMarkCard={toggleMarkCard}
          onClearMarks={clearAllMarks}
          disabled={!isPlayerActionAllowed}
          isSpymasterView={isSpymasterRole}
          targetingCardId={targetingCardId}
        />

        {/* 📝 팀장 역할일 때: 하단 힌트 입력 지령 바 (내 팀장 턴일 때만 활성화) */}
        {isHumanSpymasterRole ? (
          <SpymasterInputBar
            onSubmitHint={handleSubmitSpymasterHint}
            disabled={!isMySpymasterTurn}
            team={mySpymasterTeam}
            onGetAiSuggestion={() => getAiSuggestedHint(mySpymasterTeam)}
            unrevealedWords={unrevealedBoardWords}
          />
        ) : (
          /* ⌨️ 요원 하단 입력 컨트롤 (자동완성 칩 + 음성 인식 + 텍스트 타이핑 + 턴 패스) */
          <ActionControls
            cards={cards}
            onSelectByWord={handleSelectCardByWord}
            onPassTurn={handlePassTurn}
            onToggleVoice={handleToggleVoiceInput}
            isListening={isListening}
            voiceError={voiceError}
            disabled={!isPlayerActionAllowed}
          />
        )}
      </main>

      {/* 푸터: 크레딧 및 PWA 안내 가이드라인 */}
      <footer className="w-full bg-[#080a0f] border-t border-slate-900 py-1 sm:py-1.5 px-3 text-center text-[10px] sm:text-xs text-slate-500 font-mono">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-1 sm:gap-2">
          <span>CODENAMES : SPYMASTER AI & MULTIPLAYER <strong className="text-emerald-400">{APP_VERSION}</strong></span>
          <span className="text-amber-500/80">
            ※ PWA 안내: 캐시가 꼬일 수 있으니 꼭 기존 앱을 완전히 삭제하고 설치하셔야 합니다.
          </span>
          <a
            href="https://github.com/kiuza1004/codename"
            target="_blank"
            rel="noreferrer"
            className="text-cyan-400 hover:underline"
          >
            GitHub Repository
          </a>
        </div>
      </footer>

      {/* 👥 다인 멀티플레이어 대기실 모달 */}
      <MultiplayerModal
        isOpen={isMultiplayerModalOpen}
        onClose={() => setIsMultiplayerModalOpen(false)}
        roomId={roomId}
        roomGameMode={roomGameMode}
        roomDifficulty={roomDifficulty}
        isHost={isHost}
        players={players}
        localPlayer={localPlayer}
        onSelectRole={selectRole}
        onToggleAiFill={toggleAiFill}
        onUpdateRoomSettings={updateRoomSettings}
        onLeaveRoom={leaveRoom}
        onStartGame={handleHostStartGame}
        onCreateRoom={createRoom}
        onJoinRoom={joinRoom}
        isConnected={isConnected}
        connectionStatus={connectionStatus}
      />

      {/* 📜 작전 정밀 복기실 (아카이브) 모달 */}
      <ArchiveModal
        isOpen={showArchiveModal}
        onClose={() => setShowArchiveModal(false)}
      />

      {/* 게임 규칙 모달 */}
      {showRules && (
        <RuleModal
          onClose={() => setShowRules(false)}
        />
      )}

      {/* 멀티플레이 방 연결 상태에서 대기실 창만 닫았을 때: 솔로 시작창 노출을 차단하고 대기실 복귀 안내 표시 */}
      {phase === 'setup' && isConnected && !isMultiplayerActive && !isMultiplayerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fadeIn">
          <div className="w-full max-w-md bg-[#131927] border-2 border-cyan-500/60 rounded-3xl p-6 shadow-2xl text-center flex flex-col gap-4">
            <div>
              <span className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-widest block mb-1">
                MULTIPLAYER STANDBY
              </span>
              <h3 className="text-lg font-black text-white font-spy">
                다인 작전실 [{roomId}] 연결 대기 중
              </h3>
              <p className="text-xs text-slate-300 font-mono mt-1.5">
                현재 실제 접속 인원: <strong className="text-emerald-400">{players.filter(p => !p.isAi).length}명</strong>
                <br />
                같은 카드로 함께 플레이하려면 대기실에서 방장이 [작전 개시]를 눌러야 합니다.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setIsMultiplayerModalOpen(true)}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white font-bold text-sm font-mono shadow-lg transition-all active:scale-95"
              >
                작전 대기실 열기
              </button>
              <button
                type="button"
                onClick={leaveRoom}
                className="py-3 px-4 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/50 text-rose-200 font-bold text-xs font-mono transition-all active:scale-95"
              >
                방 나가기 (1인 모드)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1인 싱글 설정 모달 (멀티 방 미연결 상태에서만 표시) */}
      {phase === 'setup' && !isMultiplayerActive && !isConnected && !isMultiplayerModalOpen && (
        <SetupModal
          onStart={handleSoloStartGame}
          isShuffling={isShuffling}
          career={career}
          onOpenMultiplayer={() => setIsMultiplayerModalOpen(true)}
        />
      )}

      {/* 게임 오버 결과 모달 */}
      {phase === 'gameover' && (
        <GameOverModal
          winner={winner}
          playerTeam={displayTeam}
          assassinTeam={assassinTeam}
          isSpectator={isSpectator}
          isMultiplayer={isMultiplayerActive}
          isHost={isHost}
          cards={cards}
          stats={stats}
          hintHistory={hintHistory}
          onRestart={handleResetOrRestart}
        />
      )}
    </div>
  );
};

export default App;
