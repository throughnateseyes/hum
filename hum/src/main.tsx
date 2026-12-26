import { createRoot } from 'react-dom/client';
import './index.css';
import './state/theme';
import App from './App';
// after App, so the store loads in the order the app expects (the accent follows the song playing)
import './ui/songAccent';

// no StrictMode: the WebGL stage owns a single context and should mount once
createRoot(document.getElementById('root')!).render(<App />);

if (import.meta.env.DEV) {
  void Promise.all([import('./state/store'), import('./presets'), import('./fx'), import('./scenes'), import('./state/live'), import('./audio/engine'), import('./dev/thumbs'), import('./dev/perfProbe'), import('./render/quality'), import('./state/tracks'), import('./render/timeline'), import('./project/project'), import('./state/theme'), import('./painted/make')]).then(
    ([store, presets, fx, scenes, live, engine, thumbs, perf, q, tracks, timeline, project, theme, painting]) => {
      (window as unknown as Record<string, unknown>).__hum = {
        useStudio: store.useStudio,
        PRESETS: presets.PRESETS,
        fx,
        scenes,
        live: live.live,
        engine: engine.audioEngine,
        makeThumbs: thumbs.makeThumbs,
        perf,
        quality: q.quality,
        // loading songs, photos and clips, and rendering, for scripted checks
        tracks,
        project,
        painting,
        renderVideos: timeline.renderVideos,
        // the colour theme, for checking both themes
        setTheme: theme.setTheme,
      };
    },
  );
}
