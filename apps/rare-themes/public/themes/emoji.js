// Emoji Outlier: answer every prompt with one emoji. The emoji fewest people would pick scores most.
// The picker shows every emoji; each prompt only accepts the ones that fit it.
export const SET = '😂❤️🔥😭✨🥺😍🙏💀😊🤣👍💯😩😴🤡🙃😎🥰😅🤔😢😤😡🥲🫠🤯🥳😱🤮🤠👀💅🫶👏🙌💪🧠👑💔💖💕💸💰🎉🎂🍕🍔🍟🌮🍣🍜🍩🍪🧋☕🍷🍺🥂🍓🍑🍆🥑🥔🧀🥐🍞🧁🍦🌈☀️🌙⭐🌊🌸🌻🌵🍀🍁❄️⚡☔🌪️🐶🐱🐸🐧🐢🦋🐝🦄🐍🦈🐙🦖🐌🦥🦦🦩🐓🐐🐉🚀✈️🚗🚲🏠🏝️⛰️🗽🎮🎧🎸📚📱💻⌛⏰🔑🎁🪴🕯️🧸🪩🎯🧩🛌🛁🧹🧦👟🎒🗑️🚽🧻🪦👻👽🤖💩🍄🫧🔮🪐🌚🌝🎈🏆🥇🧨🪵🧊🫥🫡🤫🤐🥴😵‍💫🤑🤓😈👹🤷🙈🙉🙊🐟🐳🐌🦠🍋🌶️🥜🍿🥨🧂🥚🍳🥞🧇🥓🥩🍗🍤🥟🍱🍙🍥🥮🍡🍧🍨🍫🍬🍭🍯🥛🍵🧃🧉🍾🍸🍹';
const split = (s) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].map((x) => x.segment);
// Per prompt: the common picks first, then rarer emoji that still fit. Anything else "doesn't fit".
const TOPS = [
  ['monday', 'Monday morning in one emoji', 'Monday morning', '😴💀😩☕🫠😭😤🙃⏰🛌🥲😡🤡🧟🪦', '🥱😵‍💫🐌🦥🧊🌚😐🫥🪫🚿🧦🗑️🚽🫡🙈🥴🤮🐢🦖🧹🌧️⛈️🧻👻🪨🫗🔋🥶'],
  ['year', 'Your 2027 so far in one emoji', 'your 2027', '✨🚀🔥😎💪🥳🙏😅🫠🌈🎉💸🤡🌱🧠', '🌊🎢🧩🪴🌅🦋🐣🍀🎯🏗️🧭🪜🌀🥲🫡👑🏆🦄🐌🧨🎲🪩🌋🌕💫⚡🫧🥚'],
  ['ex', 'Your ex in one emoji', 'your ex', '🤡🗑️🐍💀🚩🙄😂🤮👻🥀🐀🚮😈🧟🤢', '🦨🐌🧊🧂🚽🪦🦟🪳🐒🥴🫥🎪🤥👹👽🦠🧻🥶🪫🍋🐟🥔🧦🫠🛑📉🔕🌚'],
  ['friday', 'Friday night in one emoji', 'Friday night', '🥳🍕🍻🎉🛌🍷🎮💃😴🍿🪩🥂🎬🍔🍺', '🎤🎳🍜🍣🌮🧋🍸🍹🕺🎧🎸🃏🧩🛁🧖📺🌃🚗🔥😈🫦🦉🌙🥡🍩🎲🧘🐈'],
  ['boss', 'Your boss in one emoji', 'your boss', '🤡😤👹💀🙄😡🐍👀🤓😈🦖🐐🤖📈🫡', '🦅🦈🐙🦉🧊⏰📧📊📉🧑‍💼👔🗣️🫠🥸😬🧐🌪️💼📋🔥🐊🦁🐝🐌🌚👻🧟🎭'],
  ['wifi', 'When the wifi drops in one emoji', 'the wifi dropping', '😡😭💀🙃😤🤬📵😩🫠🔌🗑️🦖🤡🪦😵‍💫', '🐌🧘📶🔁⏳⌛🥲😶🫥🧱🪫📴🦕🏚️🌑🕳️😱🙏🕯️🐢🗿🤯😾💔🧨🌵🏜️👴'],
  ['crush', 'Texting your crush in one emoji', 'texting your crush', '🥺😳❤️🙈😍👉💕🫣😊🥰💀😅🌹🫠🤭', '🦋💌💘💓🫶🤞🙏😬🥴🔥🍑🌚🐒🧸🍓🍯🤡📱⌨️🕰️👀🫦💐🌷😶🌸💭🎀'],
  ['gym', 'Leg day in one emoji', 'leg day', '💀😭🦵🔥💪😩🫠🐢🦒🍗🪦🤡🦿🦖🐔', '🦩🐧🦀🧱🌋🥵🫨🪜🏋️🚶🦽🛌🍌🥩🧊🍝🫗🥲🐌🗿🦍🐘🧟🐙🙃🛐🍖🐓🎢'],
  ['group', 'Your group chat in one emoji', 'your group chat', '🤡💀😂🐒🔥🙄🗣️👀🎪🦍🐸🍿🫠🧨🦆', '🦜🐝🐓🦃🎭🌪️🧃☕🍵🐍👻🫖🤫🧩🎢🚨🔊📢🪿🐦‍🔥🦖🌋🧟🎉🐈🙈🦉🪩🥳'],
  ['sunday', 'Sunday evening dread in one emoji', 'Sunday evening', '😩🫠😭💀😐🛌⏰🙃😶‍🌫️🌚📚🧺🥲🕯️🦥', '🌧️🌆🌇🫥🧊🪦🗓️📅💼🧦🍵🛁😮‍💨🙂‍↕️🌀🌑🫗🥶🐌🧹📺🍝🧟🦉😬🥀🕰️🪫🫡'],
];

// Every emoji that can be picked, in picker order: the base set, then the extras the prompts use.
const ALL = [...new Set([...split(SET), ...TOPS.flatMap((t) => split(t[3] + t[4]))])];
export default {
  id: 'emoji', host: 'emoji', name: 'Emoji Outlier', mode: 'daily', input: 'emoji', set: ALL,
  emojiMark: '🫥', accent: '#7cf0c5', accent2: '#c6a7ff', bg: '#0f1720',
  title: 'Emoji Outlier: one emoji, the rarer the better',
  tagline: 'Five prompts a day. Answer each with one emoji. The emoji fewest people would choose scores the most.',
  prompts: TOPS.map(([id, prompt, short, top, fits]) => ({ id, prompt, short, answers: split(top + fits) })),
};
