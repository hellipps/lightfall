import './styles/main.css';

import { SoundEngine } from './audio/soundEngine';
import { FixedTimestepLoop } from './engine/fixedLoop';
import { GameSimulation } from './game/simulation';
import { InputManager } from './input/inputManager';
import { GameRenderer } from './render/gameRenderer';
import { HudController } from './ui/hudController';

async function bootstrap(): Promise<void> {
  const mount = document.getElementById('canvas-mount');
  if (!mount) {
    throw new Error('Missing #canvas-mount element.');
  }

  const simulation = new GameSimulation(undefined, 'title');
  const renderer = new GameRenderer();
  await renderer.init(mount);

  const audio = new SoundEngine();

  const blurActiveButton = (): void => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
  };

  const doNextFloor = (): void => {
    blurActiveButton();
    audio.unlock();
    simulation.descendNextFloor();
    renderer.rebuildLevelGeometry(simulation.getState());
  };

  const hud = new HudController({
    onStart: () => {
      blurActiveButton();
      audio.unlock();
      simulation.startGame();
    },
    onResume: () => {
      blurActiveButton();
      audio.unlock();
      simulation.startGame();
    },
    onRestart: () => {
      blurActiveButton();
      audio.unlock();
      simulation.restart();
      renderer.rebuildLevelGeometry(simulation.getState());
    },
    onToggleMute: () => {
      blurActiveButton();
      audio.unlock();
      hud.setMuted(audio.toggleMute());
    },
    onToggleGodMode: () => {
      blurActiveButton();
      audio.unlock();
      simulation.toggleGodMode();
    },
    onNextFloor: doNextFloor,
  });

  const input = new InputManager(mount, {
    onAnyInteraction: () => audio.unlock(),
    onPauseToggle: () => simulation.togglePause(),
    onRestartPressed: () => {
      const phase = simulation.getState().phase;
      if (phase === 'dead' || phase === 'floor_clear' || phase === 'paused') {
        audio.unlock();
        simulation.restart();
        renderer.rebuildLevelGeometry(simulation.getState());
      }
    },
    onMuteToggle: () => {
      audio.unlock();
      hud.setMuted(audio.toggleMute());
    },
    onToggleGodMode: () => {
      audio.unlock();
      simulation.toggleGodMode();
    },
    onNextFloor: () => {
      if (simulation.getState().phase !== 'title') {
        doNextFloor();
      }
    },
  });

  // Expose read-only debug handle on window for automated playtesting/inspection
  (window as unknown as { __LIGHTFALL__?: unknown }).__LIGHTFALL__ = {
    getState: () => simulation.getState(),
  };

  renderer.rebuildLevelGeometry(simulation.getState());

  let lastRenderTime = performance.now();

  const loop = new FixedTimestepLoop(
    {
      step: (dt) => {
        const vw = renderer.app.screen.width;
        const vh = renderer.app.screen.height;
        const aimWorld = renderer.camera.screenToWorld(
          input.mouseScreenX,
          input.mouseScreenY,
          vw,
          vh,
        );
        const frameInput = input.sample(aimWorld.x, aimWorld.y);
        const events = simulation.step(dt, frameInput);
        const state = simulation.getState();

        renderer.consumeEvents(events, state);
        audio.consumeEvents(events, state);
        audio.update(state, dt);
      },
      render: () => {
        const now = performance.now();
        const renderDt = Math.min(0.05, Math.max(0.001, (now - lastRenderTime) / 1000));
        lastRenderTime = now;

        const vw = renderer.app.screen.width;
        const vh = renderer.app.screen.height;
        const aimWorld = renderer.camera.screenToWorld(
          input.mouseScreenX,
          input.mouseScreenY,
          vw,
          vh,
        );
        const state = simulation.getState();
        renderer.render(state, aimWorld.x, aimWorld.y, renderDt);
        hud.update(state);
      },
    },
    60,
  );

  loop.start();
}

void bootstrap();
