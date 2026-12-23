// Runs in the page: the wrist's angles in degrees against what a person can do. side 'L' | 'R'.
// bend: + towards the palm (person: 80), - towards the back (70). side: + towards the thumb (20), - towards the little finger (35). turn: + palm to the biceps (85), - palm away (80).
window.wrist = (side) => {
  const a = __iss, b = a.story.body, V = a.player.pos.constructor, Q = a.player.quat.constructor, B = b.fig.bone; b.root.updateMatrixWorld(true);
  const at = (n) => B[n + side].getWorldPosition(new V()), sh = at('upper'), el = at('fore'), wr = at('hand'), h = b.hands[side], q = h.q, e = side === 'L' ? -1 : 1, deg = 180 / Math.PI;
  const f = wr.clone().sub(el).normalize(), fingers = new V(0, 0, -1).applyQuaternion(q), back = new V(0, 1, 0).applyQuaternion(q), thumb = new V(-e, 0, 0).applyQuaternion(q), palm = back.clone().negate();
  const bend = Math.atan2(-f.dot(palm), f.dot(fingers)) * deg, dev = Math.atan2(-f.dot(thumb), f.dot(fingers)) * deg, biceps = sh.clone().sub(el); biceps.addScaledVector(f, -biceps.dot(f)).normalize();
  const pn = palm.clone().addScaledVector(f, -palm.dot(f)).normalize(), inward = new V().crossVectors(biceps, f).multiplyScalar(e), turn = Math.atan2(pn.dot(biceps), pn.dot(inward)) * deg;
  return { bend: Math.round(bend), side: Math.round(dev), turn: Math.round(turn), bad: bend > 80 || bend < -70 || dev > 22 || dev < -38 || turn > 95 || turn < -90 };
};
