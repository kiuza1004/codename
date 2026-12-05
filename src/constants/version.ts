export const APP_VERSION = 'v2.5.0 MULTI SYNC';
export const APP_BUILD_DATE = '2026-12-05 KST';
export const APP_CHANGELOG = '다인 멀티플레이 카드판·턴 100% 실시간 동기화 및 초대 링크 자동 참가 전환';

const CAREER_STORAGE_KEY = 'codenames_argon_career_v2';

export interface AgentCareerStats {
  gamesPlayed: number;
  wins: number;
  currentStreak: number;
  bestStreak: number;
  totalCorrect: number;
}

export const loadCareerStats = (): AgentCareerStats => {
  try {
    const raw = localStorage.getItem(CAREER_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    gamesPlayed: 0,
    wins: 0,
    currentStreak: 0,
    bestStreak: 0,
    totalCorrect: 0,
  };
};

export const saveCareerStats = (stats: AgentCareerStats) => {
  try {
    localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore
  }
};

export const getAgentRankTitle = (wins: number): string => {
  if (wins >= 20) return 'ARGON COMMANDER';
  if (wins >= 10) return 'MASTER SPY';
  if (wins >= 5) return 'SPECIAL AGENT';
  if (wins >= 2) return 'FIELD AGENT';
  return 'ROOKIE AGENT';
};

export const forceCacheReload = () => {
  if (typeof window !== 'undefined') {
    const navigateReload = () => {
      const url = new URL(window.location.href);
      url.searchParams.set('v', Date.now().toString());
      window.location.replace(url.toString());
    };

    try {
      const preservedKeys = [
        CAREER_STORAGE_KEY,
        'codenames_game_archives_v1',
        'codenames_player_name',
      ];
      const backups = new Map<string, string>();
      preservedKeys.forEach((key) => {
        const val = localStorage.getItem(key);
        if (val !== null) backups.set(key, val);
      });

      localStorage.clear();
      sessionStorage.clear();

      backups.forEach((val, key) => {
        localStorage.setItem(key, val);
      });

      if ('caches' in window) {
        caches
          .keys()
          .then((names) => Promise.all(names.map((name) => caches.delete(name))))
          .finally(navigateReload);
        return;
      }
    } catch {
      // ignore
    }
    navigateReload();
  }
};
