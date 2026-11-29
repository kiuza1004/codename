# 🕵️ CODENAMES : SPYMASTER AI & MULTIPLAYER (코드네임 팀장 & 다인 멀티 웹앱 - v2.4.2)

> **보드게임 '코드네임(Codenames)' 1인 솔로 AI 훈련 & 다인 실시간 P2P 멀티플레이 웹앱**  
> 1인 플레이 시 고도화된 Spymaster AI가 팀장이 되어 힌트를 제공하거나, 인간이 팀장이 되어 자율 추리 AI 요원에게 지령을 내릴 수 있습니다.  
> 다인 플레이 시 WebRTC P2P 기반으로 각자의 화면에서 **팀장(스파이마스터)**, **현장 요원**, **관전자** 역할을 나누어 대전할 수 있습니다.  
> **동시 음성 통화(WebRTC Voice Chat)**와 **작전 정밀 복기실(Replay Archive)**을 탑재하여 언제든 지난 게임을 턴 바이 턴으로 복기할 수 있습니다. (운영비용 0원)

---

## 🌐 라이브 데모 & 배포
- **공식 서비스 URL**: [https://kiuza1004.github.io/codename/](https://kiuza1004.github.io/codename/)
- **GitHub 저장소**: [https://github.com/kiuza1004/codename](https://github.com/kiuza1004/codename)

> [!IMPORTANT]
> **PWA 및 브라우저 캐시 주의사항**:  
> 캐시가 꼬일 수 있으니 꼭 기존 앱을 완전히 삭제하고 설치하셔야 합니다.  
> 웹 브라우저에서는 우측 상단의 `[🔄 캐시갱신]` 버튼을 누르거나 `Ctrl + F5` (강력 새로고침)를 실행하십시오.

---

## ⚡ v2.4.2 핵심 기능 및 업데이트 요약

### 1. 한 화면(No-scroll) 정밀 수직 피팅 레이아웃
- **상단 팀장 힌트창 3줄 슬림화 (`SpymasterPanel`)**:
  - 1줄: 팀 식별 배지, 연속 성공 콤보, 기록 토글, **[턴 종료]** 버튼.
  - 2줄: 암호 단어, 목표 수량, 남은 지목 기회(회).
  - 3줄: 팀장 연산 상태 및 AI 요원의 실시간 추리 이유 브리핑.
- **5열 카드 그리드 최적화 (`CardGrid`)**:
  - 카드 높이 10% 확대 피팅 (`h-12 sm:h-16 md:h-18 lg:h-20`, 48px~80px).
  - 공개된 카드(뒷면)의 `CLEAR` / `FAIL` 스탬프가 카드 밖으로 밀리지 않고 내부 하단에 정렬 (`overflow-hidden`, `flex-1 min-h-0`).
  - 중복 상단 배너를 제거하여 **힌트창 - 카드판 - 지목창**이 한 화면에 쏙 들어오는 쾌적한 조작 환경 제공.

### 2. 인간형 AI 시맨틱 자율 추리 엔진 (`operativeAi.ts`)
- **키카드 블라인드 (Blind Keycard)**: 정답 키카드를 몰래 보지 않고 보드 위 단어와 팀장 힌트 간의 의미 연관도만으로 인간처럼 고뇌하고 추리.
- **200+ 단어 의미론적 카테고리 매핑**: 단어 간 연관 강도를 계산하여 확률적 선택 및 인간적 오답/실수/암살자 피격 시뮬레이션.
- **자율 턴 패스 (Safety Pass)**: 확실한 연관 단어가 없으면 무모하게 찍지 않고 안전하게 턴을 넘김.
- **실시간 추리 브리핑 및 조준 연출**: 1.2초 분석 ➔ 목표 카드 조준(네온 링 및 `[🎯 조준]` 배지) ➔ 지목의 시각적 프로세스 제공.
- **[💡 AI 추천 힌트]**: 인간 팀장이 힌트 출제에 어려움을 겪을 때 AI가 최적의 단어와 수량을 자동 추천.

### 3. 실시간 P2P 다인 멀티 작전실 & 음성 통화
- **WebRTC P2P 직접 통신**: 별도의 중앙 게임 서버 없이 브라우저 간 직접 연결 (서버 비용 0원).
- **공석 AI 자동 충원**: 인원이 부족한 포지션(팀장 또는 요원)은 지능형 AI가 자동 채움.
- **실시간 양방향 음성 통화 (WebRTC Voice Chat)**: 마이크 음소거 및 듣기 차단 기능 탑재.

### 4. 작전 정밀 복기실 (Archive)
- 게임 종료 시 턴 바이 턴 힌트, 지목 결과, 성공/실패 여부를 영구 자동 저장.
- 헤더의 **[복기]** 버튼을 통해 지난 작전의 전개 과정을 언제든 열람 가능.

### 5. 2가지 게임 모드 지원
- **낱말 모드 (Word Mode)**: 5×5 정식 규격 (25장 그리드). 실제 공식 보드게임 한글 단어 200여 종 탑재.
- **그림 모드 (Picture Mode)**: 5×4 정식 룰 규격 (20장 그리드). 저작권 없는 100종의 초현실주의 이중 메타포 벡터 SVG 카드 풀 탑재.

---

## 🛠️ 기술 스택 및 비용 정보
- **프론트엔드**: React 18, TypeScript, Tailwind CSS, Lucide React, Canvas-Confetti
- **빌드 도구**: Vite 5 (`vite-plugin-pwa` 완벽 호환 구조)
- **네트워크**: PeerJS (WebRTC P2P 데이터 채널 & 미디어 스트림)
- **음성 인식 (STT)**: Web Speech API (`webkitSpeechRecognition` / `SpeechRecognition`)
- **음성 합성 (TTS)**: Web Speech API (`speechSynthesis`)
- **오디오 합성 엔진**: Web Audio API (합성 오실레이터 기반의 무지연 사운드 효과)
- **비용**: 100% 브라우저 로컬 엔진 기반으로 **외부 API 호출 비용 0원**입니다.

---

## 🚀 로컬 실행 방법

### 방법 1. 윈도우 원클릭 실행 (가장 추천)
프로젝트 루트의 **`start.bat`** 파일을 더블 클릭하면 브라우저가 열리며 즉시 실행됩니다.

### 방법 2. 터미널 명령어로 실행
```bash
# 1. 의존성 설치
npm install

# 2. 로컬 개발 서버 구동 (포트 3000)
npm run dev

# 3. 프로덕션 빌드 검증
npm run build
```

---

## 📂 프로젝트 구조

```plaintext
codename/
├── src/
│   ├── components/
│   │   ├── ActionControls.tsx     # 하단 요원 조작 패널 (자동완성 칩, 마킹 지목, 음성 마이크, 턴 종료)
│   │   ├── ArchiveModal.tsx       # 작전 정밀 복기실 (과거 게임 턴 바이 턴 기록 열람)
│   │   ├── CardGrid.tsx           # 5열 전술 카드 그리드 (10% 확대 피팅, CLEAR 스탬프, 핀 마킹)
│   │   ├── GameOverModal.tsx      # 작전 종료 리포트 (등급 판정 S+ ~ C, 원본 키카드 복기)
│   │   ├── Header.tsx             # 2단 반응형 헤더 (스코어보드, 복기, 멀티작전, 캐시갱신)
│   │   ├── MultiplayerModal.tsx   # 다인 멀티 대기실 (방 생성/입장, 4개 역할 분담, AI 채우기)
│   │   ├── SetupModal.tsx         # 시작 모달 (무스크롤 컴팩트 피팅, 모드/난이도/팀 선택)
│   │   ├── SpymasterInputBar.tsx  # 하단 팀장 지령 바 (단어 입력, 수량, AI 추천 힌트)
│   │   ├── SpymasterPanel.tsx     # 3줄 슬림 팀장 힌트창 (메타, 힌트/목표, AI 추리 브리핑, 턴 종료)
│   │   └── VoiceChatBar.tsx       # 실시간 WebRTC 보이스 통화 바 (음소거, 룸 ID 복사)
│   ├── constants/
│   │   └── version.ts             # 버전 정보, 강제 캐시 갱신 함수, 커리어/계급 로직
│   ├── data/
│   │   └── pictures.ts            # 저작권 안전 100종 초현실주의 벡터 SVG 그림 데이터셋
│   ├── hooks/
│   │   ├── useCodenames.ts        # 핵심 게임 엔진 상태 관리 및 AI 요원/팀장 턴 처리
│   │   └── useMultiplayerGame.ts  # WebRTC P2P 네트워크 이벤트 브로드캐스팅 및 보이스 훅
│   ├── utils/
│   │   ├── archive.ts             # 작전 복기 데이터 영구 보관 매니저
│   │   ├── audio.ts               # Web Audio API 사운드 효과
│   │   ├── operativeAi.ts         # 인간형 AI 요원 시맨틱 자율 추리 엔진
│   │   ├── p2p.ts                 # PeerJS P2P 연결 및 음성 스트림 관리자
│   │   └── spymasterAi.ts         # ARGON 스파이마스터 AI 힌트 생성 엔진
```
