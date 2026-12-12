export type GamePhase =
  | "TITLE"
  | "PLAYING"
  | "PAUSED"
  | "LEVEL_CLEAR"
  | "GAME_OVER"
  | "VICTORY";

export interface Chrome {
  phase: GamePhase;
  high: number;
  muted: boolean;
  score: number;
}

export interface NeonApi {
  start: () => void;
  togglePause: () => void;
  toggleMute: () => void;
  restart: () => void;
  hold: (code: string, down: boolean) => void;
  dispose: () => void;
}

export function mountNeonRunner(
  canvas: HTMLCanvasElement,
  onChrome: (chrome: Chrome) => void,
): NeonApi;
