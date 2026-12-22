// The one question Ask Mate offers on a screen, chosen from what is on it.
// It only fills the box: the owner reads it and taps send, because each chat
// counts towards their monthly allowance.
export function homeQuestion({ tone, rain, next } = {}) {
  if (rain) return 'What should I do with the pool after heavy rain?';
  if (tone === 'wait') return "Why can't we swim yet, and what fixes it?";
  if (tone === 'stale' || tone === 'unknown') return 'What should I test before we swim?';
  if (next?.action) return `Why do I need to ${next.action[0].toLowerCase()}${next.action.slice(1)}?`;
  return 'How do I keep the water this good?';
}

export function planQuestion(next) {
  return next?.action
    ? `How do I safely ${next.action[0].toLowerCase()}${next.action.slice(1)}?`
    : 'When should I test again?';
}

export const fixerQuestion = (title) => `My pool problem is "${title}". What do I do first?`;
