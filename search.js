import { builtInLessons } from './lessons.js';

export function searchLessons(query) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return builtInLessons
    .filter(item => {
      const hay = `${item.title} ${item.scope} ${item.tags.join(' ')} ${item.snippet} ${item.metrics}`.toLowerCase();
      return !terms.length || terms.every(t => hay.includes(t));
    })
    .map(item => ({ ...item, layer: 'lesson', historical: false }));
}
