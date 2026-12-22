// Radio lines for the spacewalk, spoken as a wordless murmur with subtitles. Keys are the steps in eva.js.
export const PITCH = { Control: 105, Station: 165, Mei: 208, Ines: 172, Tomas: 98 };
export const SPACEWALK = {
  vent1: [['Station', 'Suit looks good from here. Start venting when you are ready.']],
  check: [['Control', 'We see you holding at thirty-four. Check your gloves, then carry on.']],
  hatch: [['Station', 'That is vacuum. The hatch is yours.']],
  clip: [['Control', 'Hook on before anything else. We can wait.']],
  travel: [['Station', 'Follow the yellow rails up. The dead unit is on the truss.'], ['Control', 'Sunset in about four minutes. Your lamps will come on by themselves.']],
  unplug: [['Control', 'Boots locked. Plug first, then the four bolts.']],
  pull: [['Station', 'All four are out. It is heavier than it looks, so go slowly.']],
  insert: [['Control', 'New unit in hand. Line up the rails and let it slide.']],
  unlock: [['Station', 'Lights are back in here. Nicely done.'], ['Control', 'Good power on our side too. Come on home.']],
  close: [['Station', 'Welcome back. Close it up and we will give you some air.']],
};
export const COMMS = [
  ['Control', 'Station, we read you. Nothing for you this pass.'], ['Control', 'Reminder that the treadmill filter is due today.'],
  ['Control', 'Clear skies under you for the next ten minutes, if anyone is near a window.'], ['Control', 'Copy your numbers, Station. All of them look good.'],
];
