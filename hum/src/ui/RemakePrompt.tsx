/**
 * Clips or photos added after the video was made don't change it by themselves: a small bar at the
 * foot of the stage says so and remakes the video with them in one tap (state/tracks.ts useNewMedia
 * counts them). It goes once a video is being made again, a new song goes on, or on Not now.
 */
import { useEffect } from 'react';
import { makeVideo } from '../state/plan';
import { useStudio } from '../state/store';
import { useNewMedia } from '../state/tracks';
import { Sparkle, X } from './Icons';

export function RemakePrompt() {
  const { clips, photos } = useNewMedia();
  const busy = useStudio((s) => s.planning || !!s.clip || s.perform);

  // a Make (this one or any other) uses everything that's in; a new song starts over
  useEffect(
    () =>
      useStudio.subscribe((s, p) => {
        if ((s.planning && !p.planning) || s.track !== p.track) useNewMedia.setState({ clips: 0, photos: 0 });
      }),
    [],
  );

  if ((!clips && !photos) || busy) return null;
  const what = [clips && `${clips} clip${clips > 1 ? 's' : ''}`, photos && `${photos} photo${photos > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
  return (
    <div className="remake-prompt" role="status">
      <span>
        <b>{what}</b> added. The video doesn’t have {clips + photos > 1 ? 'them' : 'it'} yet.
      </span>
      <button className="btn sm primary" onClick={() => void makeVideo('', { fresh: true })}>
        <Sparkle width={12} height={12} /> Remake with {clips + photos > 1 ? 'them' : 'it'}
      </button>
      <button className="btn icon sm ghost" aria-label="Not now" data-tip="Not now" onClick={() => useNewMedia.setState({ clips: 0, photos: 0 })}>
        <X width={12} height={12} />
      </button>
    </div>
  );
}
