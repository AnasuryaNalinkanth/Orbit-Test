// Computes sounds away from the game's own thread, so nothing stutters while they are made.
import * as Synth from './synth.js';
import { humToVoice } from './mei.js';
const S = { ...Synth, humToVoice };
onmessage = ({ data: { id, fn, args } }) => { const d = fn === 'take' ? S.TAKES[args[1]](args[0], args[2]) : S[fn](...args); postMessage({ id, d }, [d.buffer]); };
