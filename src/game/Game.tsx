import { useEffect, useRef, useState, type PointerEvent } from "react";
import { mountNeonRunner, type Chrome, type NeonApi } from "@/game/engine";

const INITIAL: Chrome = { phase: "TITLE", high: 0, muted: false, score: 0 };

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<NeonApi | null>(null);
  const [chrome, setChrome] = useState<Chrome>(INITIAL);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const api = mountNeonRunner(canvas, setChrome);
    apiRef.current = api;
    return () => {
      api.dispose();
      apiRef.current = null;
    };
  }, []);

  const showCta =
    chrome.phase === "TITLE" || chrome.phase === "GAME_OVER" || chrome.phase === "VICTORY";
  const cta =
    chrome.phase === "TITLE" ? "Jack in" : chrome.phase === "GAME_OVER" ? "Reboot" : "Run it back";
  const inRun = chrome.phase === "PLAYING" || chrome.phase === "PAUSED";

  function focusShell() {
    shellRef.current?.focus();
  }

  function hold(code: string) {
    return {
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        focusShell();
        apiRef.current?.hold(code, true);
      },
      onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
        apiRef.current?.hold(code, false);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      },
      onPointerCancel: () => apiRef.current?.hold(code, false),
    };
  }

  return (
    <div
      className="shell"
      ref={shellRef}
      tabIndex={0}
      onPointerDown={focusShell}
    >
      <header className="topbar">
        <div>
          <p className="kicker">Cyber platformer</p>
          <p className="wordmark">
            Neon <span>Runner</span>
          </p>
        </div>
        <p className="best">Best {String(chrome.high).padStart(6, "0")}</p>
        <div className="top-actions">
          <button type="button" className="icon-btn" onClick={() => apiRef.current?.toggleMute()}>
            {chrome.muted ? "Sound" : "Mute"}
          </button>
          {inRun ? (
            <button type="button" className="icon-btn" onClick={() => apiRef.current?.togglePause()}>
              {chrome.phase === "PAUSED" ? "Resume" : "Pause"}
            </button>
          ) : null}
          {chrome.phase !== "TITLE" ? (
            <button type="button" className="icon-btn" onClick={() => apiRef.current?.restart()}>
              Restart
            </button>
          ) : null}
        </div>
      </header>

      <div className="stage">
        <canvas
          ref={canvasRef}
          className="game-canvas"
          width={800}
          height={500}
          aria-label="Neon Runner"
        />
        {showCta ? (
          <div className="cta-layer">
            <button
              type="button"
              className="btn-jack"
              onClick={() => {
                focusShell();
                apiRef.current?.start();
              }}
            >
              {cta}
            </button>
          </div>
        ) : null}
      </div>

      <div className="touch-controls" aria-hidden={chrome.phase === "TITLE"}>
        <div className="touch-cluster">
          <button type="button" className="touch-btn" aria-label="Move left" {...hold("ArrowLeft")}>
            Left
          </button>
          <button type="button" className="touch-btn" aria-label="Move right" {...hold("ArrowRight")}>
            Right
          </button>
        </div>
        <div className="touch-cluster">
          <button type="button" className="touch-btn touch-fire" aria-label="Run or fire" {...hold("KeyX")}>
            Fire
          </button>
          <button type="button" className="touch-btn touch-jump" aria-label="Jump" {...hold("Space")}>
            Jump
          </button>
        </div>
      </div>

      <p className="legend">
        <span>
          <kbd>A</kbd>
          <kbd>D</kbd> move
        </span>
        <span>
          <kbd>Space</kbd> jump
        </span>
        <span>
          <kbd>Shift</kbd> run
        </span>
        <span>
          <kbd>X</kbd> fire when plasma
        </span>
        <span>
          <kbd>P</kbd> pause
        </span>
        <span>
          <kbd>M</kbd> mute
        </span>
        <span>
          <kbd>R</kbd> restart
        </span>
      </p>
    </div>
  );
}
