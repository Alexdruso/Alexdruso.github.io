// ─────────────────────────────────────────────────────────────────────────────
//  MAKE IT YOURS. Everything personal about the game is in this file.
//  Note: the site and its repository are public, so keep surnames out of it.
// ─────────────────────────────────────────────────────────────────────────────
export const PERSONAL = {
  // Her name or nickname. Empty = the game just says "you".
  her: '',
  // How your name shows up on her phone in the game.
  him: 'boyfriend',

  // What the runner looks like (any CSS hex colour).
  look: { hair: '#2b1d18', longHair: true, skin: '#f0c8a8', jacket: '#f3ead8', bottom: '#33466b', bag: '#a3203a', shoes: '#f7f7f2' },

  // Texts you send at the worst possible moment.
  texts: [
    'good morning <3 are you awake',
    'you are awake right',
    'you said "five more minutes" forty minutes ago',
    'run like the 7-Eleven has one egg sando left',
    'I believe in you. statistically I should not',
    'did you take your keys',
    'do not answer this. you are running. why are you reading',
    'love you. also LEFT. no, other left',
    'send a photo when you are in class. no blurry ones',
  ],

  // One line for each of the five hidden taiyaki, in the order she finds them.
  taiyaki: [
    'Taiyaki 1 of 5. Still warm. Like me, after you steal the blanket.',
    'Taiyaki 2 of 5. Head first or tail first? This decides everything.',
    'Taiyaki 3 of 5. You are very late and very cute.',
    'Taiyaki 4 of 5. One more. Then there is something for you.',
    'Taiyaki 5 of 5. All right. You found it.',
  ],

  // Opens when she has all five. A blank line starts a new paragraph.
  letter: `You ran across a whole campus, dodged a taxi, three clubs and a professor, and still stopped for every single fish-shaped pastry. That is exactly why I made you this.

Late or on time, first period or sixth, I am always happy when you arrive.

You were never late for me.`,
  signed: 'your boyfriend',
};
