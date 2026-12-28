// All the campus humour. Class hours, building positions, cafés and the missing
// Building 5 come from Sophia's public guide and map; people and rooms are invented.
export const LINES = {
  student: {
    hit: ['my reaction paper!', 'I had almost finished the attendance code!', 'ow. tell sensei I died here', 'my iced latte! it was 100 yen of joy'],
    near: ['first period?', 'run! they take attendance first!', 'is it Building 3 or Building 9? nobody knows', 'ganbatte!'],
  },
  shinkan: {
    hit: ['great, you are in the club now!', 'thank you for joining!', 'practice is at 6 am!'],
    near: ['tennis circle? we never play tennis!', 'free dinner tonight!', 'are you a first-year? do you want to be?', 'no experience needed! none of us have any!'],
  },
  shukatsu: {
    hit: ['I have an interview in eleven minutes!', 'my greatest weakness is being knocked over', 'this is my only suit!'],
    near: ['my strength is teamwork', 'I was the vice-leader of my circle', 'the vice-leader. like everyone'],
  },
  tourist: {
    hit: ['is this the Shibuya scramble?', 'so authentic!'],
    near: ['excuse me, where are the Your Name stairs?', 'Sofia? like in Bulgaria?', 'is this the palace?', 'sumimasen! sumimasen! ...ok'],
  },
  obaachan: {
    hit: ['I have survived worse than you, dear'],
    near: ['in my day we were late uphill', 'tie your shoelaces', 'eat something! you are all bones!'],
  },
  father: {
    hit: ['I forgive you. Moodle will not', 'men and women for others. not INTO others'],
    near: ['go in peace. but faster', 'I will pray for your attendance', 'patience is a virtue. today, not so much'],
  },
  exchange: {
    hit: ['mamma mia, my gyoza!', 'in Italy this is considered on time!'],
    near: ['class starts at 9? as in, exactly 9?', 'I live forty seconds away and I am later than you', 'has anyone seen Building 5?'],
  },
  guard: {
    hit: ['ohayo gozaimasu (from the floor)'],
    near: ['ohayo gozaimasu!', 'good morning! no running! ...good luck!', 'I see you at this time every week'],
  },
  eagle: {
    hit: ['SQUAWK!', '(the eagle has fallen)', '(muffled) it is 40 degrees in here'],
    near: ['(gives you a wing five)', '(judges you silently)', 'Lux Veritatis! Run-us Fast-us!', '(points a wing at the clock)'],
  },
  prof: {
    hit: ['this will be reflected in your participation grade', 'ah. I know that face. I will remember that face'],
    near: ['we appear to be going to the same place', 'if you arrive after me, you are absent', 'did you do the reading?'],
  },
  taxi: ['The driver bowed. You bowed. The car behind bowed. Three seconds gone.', 'The taxi door opened automatically. You were not a customer.'],
};

export const OBSTACLES = {
  cone: ['You apologised to a traffic cone.', 'The cone was there since 1932, probably.'],
  bike: ['Bicycle parking is prohibited here. As the bicycle has just proved.', 'You have been assigned one (1) bicycle.'],
  sign: ['The sign said NO RUNNING.', 'You hit the poster about campus safety.'],
  banner: ['Slide under the banner. SLIDE. With Shift.', 'You are now wearing the festival banner.'],
  wet: ['The floor was wet. It said so. In four languages.'],
  legs: ['Someone was asleep there since fifth period yesterday.'],
  boxes: ['Those were the handouts for your class.'],
};

export const FLYERS = [
  ['TENNIS CIRCLE', 'no tennis. only dinner.'], ['INTERNATIONAL FRIENDSHIP CLUB', 'we are all from Saitama'],
  ['FUTSAL (CO-ED, CHILL)', 'the captain cries'], ['A CAPPELLA', 'you will hear us in every stairwell'],
  ['MOUNTAIN CLUB', 'there are stairs in Building 2. come train'], ['BUILDING 5 SEARCH PARTY', 'since 1987. no results.'],
];

// Where first period may be. Subjects are invented; so are the room numbers.
export const CLASSES = {
  1: 'Introduction to Being on Time', 2: 'Philosophy of the Elevator', 3: 'Kanji for People Who Panic',
  6: 'Global Studies, Local Naps', 7: 'Advanced Group Work (You Will Do It Alone)', 9: 'Theology and Breakfast',
  10: 'Intensive Napping II', 11: 'Sustainable Procrastination', 12: 'Applied Onigiri', 13: 'Seminar on Seminars', L: 'Quiet Studies',
};

export const WRONG = [
  'Quantum Chemistry. Everyone turned around. Everyone.',
  'French III. "Vous êtes en retard." You closed the door slowly.',
  'An a cappella rehearsal. They added you to the harmony.',
  'Broom cupboard. Honestly, tempting.',
  'Wrong room. You sat down, opened your notebook, then noticed. Two seconds of dignity lost.',
  'A job interview. You got the job. You declined.',
  'Thesis defence. The candidate looked at you with hope.',
  'A professor alone, eating a melon pan. You will both forget this.',
];

export const LIFT = ['Waiting for the elevator. So is everyone else.', 'It is going down first.', 'Stopping at every floor. Every. Floor.', 'Someone got on to go up one floor.'];
export const STAIRS = ['Stairs. Your knees have left the chat.', 'You are doing this for the attendance points.', 'Sophia means wisdom. Wisdom would have woken up earlier.'];

export const PLACES = {
  field: 'Sanadabori: a sports field in the old castle moat. Even the goalkeeper is on time.',
  station: 'Yotsuya: a subway line that runs above your head, and another at the centre of the Earth.',
  church: 'St. Ignatius. A quick prayer costs 0.4 seconds. The needle points at the time.',
  tower: 'Sophia Tower, 17 floors. The top ones are offices, full of people who arrived on time.',
  statue: 'The statue is holding up a cross. Or asking if you have seen Building 5.',
  north: 'North Gate. Building 12 is next to Building 7, near 6 and 2. Obviously.',
  main: 'Main Gate. The guard has already seen you.',
  seven: '7-Eleven, Building 12, B1. You do not have time. You are looking at the egg sando.',
  brick: 'Building 1, 1932. It survived air raids and first period. The steps are for people with free time.',
  garden: 'The Kulturheim: an old wooden villa in a quiet garden. You are the loudest thing here since 1912.',
  courtyard: 'Active Commons. People lying on the grass. They do not have first period. You hate them.',
  library: 'The Library. Open early. You have only heard rumours.',
};

export const END = {
  early: [['Early. Suspicious.', 'Sensei checks the clock, then checks you, then checks the clock again.'], ['Front row energy', 'You had time to buy an onigiri. You will think about that onigiri for 100 minutes.']],
  ok: [['Present!', 'You said "hai" like someone who has been sitting there for an hour.'], ['On time, technically', 'Your lungs will arrive in second period.']],
  close: [['Lux Veritatis. Barely.', 'You slid through the door during your own name.'], ['Photo finish', 'Sensei was already at the S names.']],
  cancelled: [['Kyūkō. Class cancelled.', 'It was posted at 8:58. On the page you never check. You are alone in Room ROOM, and you are magnificent.']],
  late: [['Absent.', 'The chime rang. You have 100 minutes to write a very moving e-mail.'], ['9:01', 'You peeked through the little window. Everyone peeked back.'], ['Zannen!', 'You could still make second period. You will not make second period.']],
  bulgaria: [['Sofia University', 'You got back on the train, fell asleep, and woke up at Sofia University. In Bulgaria. Lovely campus. Wrong continent.']],
  five: [['Building 5', 'It is not on the campus map. You opened the door anyway. Inside: every umbrella ever stolen from the 7-Eleven stand, and a professor who says you are right on time.']],
};
