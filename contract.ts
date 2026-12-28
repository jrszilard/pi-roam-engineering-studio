// Contract for the Engineering Studio plugin: the caddy Review thing, its state, methods and shared copy.
// No I/O here — everything is a declaration the Pi Roam runtime resolves at load time.
import { editor, participant, viewer, str, arr, int, num, nul, opt, union, lit, method, obj, bool, type IdOf } from '@earendil-works/pi-roam/v1';
import { studio } from './plugin.ts';
export { studio };

export const messages = studio.messages({
  en: { title: 'Engineering Studio', openStudio: 'Open Engineering Studio', read: 'Read', pin: 'Pin questions and add review notes', operate: 'Manage isolated workers', publish: 'Publish 3D workshop scenes' }
});

export const ReviewView = studio.view('review');

const Check = obj({ index: int({ min: 0, max: 31 }), kind: str({ min: 1, max: 24 }),
  binding: str({ min: 64, max: 64 }), digest: str({ min: 64, max: 64 }),
  effort: str({ min: 3, max: 6 }), confirmWrite: bool() });

const Settings = obj({
  kind:str({ min:1, max:24 }), revision:int({ min:0, max:1000000 }), enabled:bool(),
  effort:str({ min:3, max:6 }), turns:int({ min:8, max:16 }), seconds:int({ min:10, max:30 }),
});
const Interrupted = obj({
  index:int({ min:0, max:31 }), kind:str({ min:1, max:24 }),
  digest:str({ min:64, max:64 }), boot:str({ min:1, max:64 }),
});
const Markup = obj({
  id: str({ min: 2, max: 33 }), kind: str({ min: 3, max: 3 }),
  x: opt(num()), y: opt(num()), w: opt(num()), h: opt(num()),
  space: opt(str({ min: 2, max: 3 })),
  scene: opt(str({ min: 1, max: 48 })),
  p3d: opt(arr(num())),
  local3d: opt(arr(num())),
  b3d: opt(arr(num())),
  phase: opt(num()),
  cam: opt(arr(num())),
  option: str({ min: 1, max: 48 }), part: str({ min: 1, max: 48 }),
  sample: int({ min: 0, max: 200 }), pinIndex: union([int({ min: 0, max: 31 }), nul()]),
  note: str({ min: 1, max: 320 }),
});
const BenchMedia = obj({
  name: str({ min: 1, max: 120 }),
  sha256: union([str({ min: 64, max: 64 }), nul()]),
});
const BenchInput = obj({
  id: str({ min: 2, max: 33 }),
  product: str({ min: 1, max: 16 }),
  revision: str({ min: 1, max: 40 }),
  card_sha256: union([str({ min: 64, max: 64 }), nul()]),
  feature: str({ min: 1, max: 80 }),
  unit: str({ min: 1, max: 8 }),
  predicted: union([num(), nul()]),
  measured: union([num(), nul()]),
  condition: str({ min: 1, max: 16 }),
  media: arr(BenchMedia),
  words: str({ min: 1, max: 600 }),
  recorded_at: str({ min: 1, max: 40 }),
});

// Append only. A stable slot in this review always selects the same validated question.
export const ReviewV1 = studio.thing('review', {
  version: 1,
  make: { atLeast: editor, for: 'people' },
  state: { questions: arr(str()), jobs: arr(str()), notes: arr(str()), markups: arr(str()), bench: arr(str()), scenes: arr(str()), boot: str(), preferences: str() },
  methods: {
    pin: method(str({ max: 4096, min: 1 })),
    ask: method(int({ min: 0, max: 31 })),
    startCheck: method(Check), cancelCheck: method(Check),
    configure: method(Settings), acknowledge: method(Interrupted),
    exchange: method(obj({
      left: int({ min: 0, max: 31 }), right: int({ min: 0, max: 31 }),
      op: str({ min: 1, max: 16 }), digest: str({ min: 64, max: 64 })
    }), str({ min: 1, max: 2048 })),
    addNote: method(obj({
      left: int({ min: 0, max: 31 }), right: int({ min: 0, max: 31 }),
      leftCase: str({ min: 64, max: 64 }), rightCase: str({ min: 64, max: 64 }),
      choice: str({ min: 1, max: 5 }), note: str({ min: 1, max: 960 })
    })),
    addMarkup: method(Markup),
    removeMarkup: method(str({ min: 2, max: 33 })),
    sendMarkups: method(obj({ scene: str({ min: 1, max: 48 }), note: opt(str({ min: 0, max: 320 })) })),
    addBench: method(BenchInput),
    removeBench: method(str({ min: 2, max: 33 })),
    publishScene: method(str({ min: 2, max: 49152 }), str({ min: 1, max: 40 })),
    removeScene: method(str({ min: 1, max: 40 })),
  },
  ticks: {
    read: { label: messages.message('read'), gives: ['questions', 'jobs', 'notes', 'markups', 'bench', 'scenes', 'boot', 'preferences'], atLeast: viewer },
    publish: { label: messages.message('publish'), gives: ['read', 'publishScene'], atLeast: participant },
    operate: { for: 'people', label: messages.message('operate'), gives: ['read', 'startCheck', 'cancelCheck', 'configure', 'acknowledge', 'exchange'], atLeast: editor },
    contribute: { for: 'people', label: messages.message('pin'), gives: ['read', 'pin', 'ask', 'addNote', 'addMarkup', 'removeMarkup', 'sendMarkups', 'addBench', 'removeBench', 'publishScene', 'removeScene'], atLeast: participant }
  }
});

// Keep v1's stored scene value intact. Older pages must reopen to bind new snapshots.
export const ReviewV2 = ReviewV1.evolve(e => e
  .addState('timeline', arr(str()))
  .addMethod('logIteration', str({ min:2, max:8192 }), str())
  .changeTick('read', { gives: ['questions', 'jobs', 'notes', 'markups', 'bench', 'scenes', 'boot', 'preferences', 'timeline'] })
  .changeTick('publish', { gives: ['read', 'publishScene', 'logIteration'] })
  .changeTick('contribute', { gives: ['read', 'pin', 'ask', 'addNote', 'addMarkup', 'removeMarkup', 'sendMarkups', 'addBench', 'removeBench', 'publishScene', 'removeScene', 'logIteration'] }));

// No new stored values. Older Review clients need not know about the private library.
export const ReviewV3 = ReviewV2.evolve(e => e
  .addMethod('handoffReview', obj({ op: union([lit('list'),lit('open'),lit('check')]), key: str({max:64}) }), str())
  .addMethod('askHandoff', obj({ key: str({min:64,max:64}), point: str({min:2,max:6144}) }), str())
  .changeTick('read', { gives: ['questions','jobs','notes','markups','bench','scenes','boot','preferences','timeline','handoffReview'] })
  .changeTick('contribute', { gives: ['read','pin','ask','addNote','addMarkup','removeMarkup','sendMarkups','addBench','removeBench','publishScene','removeScene','logIteration','askHandoff'] }));

// The transcript receives only the saved visual entry on explicit submission.
export const ReviewV4 = ReviewV3.evolve(e => e
  .addMethod('discussVisual',obj({id:str({min:3,max:12})}),str())
  .changeTick('contribute',{gives:['read','pin','ask','addNote','addMarkup','removeMarkup','sendMarkups','addBench','removeBench','publishScene','removeScene','logIteration','askHandoff','discussVisual']}));

// Additive controls and a separate drawing index. Older scene journals remain untouched.
export const Review = ReviewV4.evolve(e => e
  .addState('drawings', arr(str()))
  .addMethod('openDrawing', obj({id:str({min:2,max:4})}), str())
  .addMethod('saveDrawing', str({min:2,max:800000}), str())
  .addMethod('discussDrawing', obj({id:str({min:2,max:4}),hash:str({min:64,max:64})}), str())
  .changeTick('read', { gives: ['questions','jobs','notes','markups','bench','scenes','boot','preferences','timeline','handoffReview','drawings','openDrawing'] })
  .changeTick('contribute', { gives: ['read','pin','ask','addNote','addMarkup','removeMarkup','sendMarkups','addBench','removeBench','publishScene','removeScene','logIteration','askHandoff','discussVisual','saveDrawing','discussDrawing'] }));

// The transcript gets a reference, not a permanent second copy of a person's question.
export type Asked = { version: 1; review: IdOf<typeof Review>; index: number; binding: string };
export const Question = studio.entry<Asked>('question');
