/** how the person likes it done: asked at every stage or not at all, looked over or not. It counts for this song and the next ones */
import { Toggle } from '../controls';
import { setWays, usePaintWays } from './seam';

export function Ways() {
  const { auto, careful } = usePaintWays();
  return (
    <section className="dw-part dw-ways">
      <h3>How it goes</h3>
      <div>
        <span>
          Ask me at each stage
          <small>{auto ? 'It goes through by itself, in the first direction that comes to mind.' : 'It waits for your yes three times, before anything long is drawn.'}</small>
        </span>
        <Toggle on={!auto} onChange={(on) => setWays({ auto: !on })} label="Ask me at each stage" />
      </div>
      <div>
        <span>
          Look over every place
          <small>{careful ? 'Claude looks at each finished place once more. Two minutes more for each.' : 'Only where the checks find something wrong.'}</small>
        </span>
        <Toggle on={careful} onChange={(on) => setWays({ careful: on })} label="Look over every place" />
      </div>
    </section>
  );
}
