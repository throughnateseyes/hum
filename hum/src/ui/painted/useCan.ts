import { useAccessGate } from '../../director/access';
import { FAKE } from '../../painted/ask';

/** Claude can be asked to draw from here: on the person's own computer, or with made-up answers while the screens are worked on */
export const useCan = () => useAccessGate((s) => s.via === 'subscription') || FAKE;
