export {};

declare global {
  interface Window {
    __controlsTest?: {
      getX: () => number;
      getVx: () => number;
      getFacing: () => number;
      getPhase: () => string;
      setKeys: (codes: string[]) => void;
    };
  }
}
