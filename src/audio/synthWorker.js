// Computes sounds away from the game's own thread, so nothing stutters while they are made.
import * as S from './synth.js';
onmessage = ({ data: { id, fn, args } }) => { const d = fn === 'take' ? S.TAKES[args[1]](args[0], args[2]) : S[fn](...args); postMessage({ id, d }, [d.buffer]); };
