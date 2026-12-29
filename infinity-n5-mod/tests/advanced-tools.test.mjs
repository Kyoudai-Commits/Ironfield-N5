import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  DECK_STATE,
  createDeck,
  drawCard,
  drawCards,
  discardCard,
  recycleHand,
  getHand,
  coverCard,
  uncoverCard,
  getDeckStats,
  BOARDING_RANGE,
  createTransport,
  embark,
  unload,
  getBoardingRange,
  getBoardedModels,
  canBoard,
  createReplayer,
  recordAction,
  getCurrentAction,
  nextStep,
  prevStep,
  jumpToStep,
  resetReplay,
  getReplaySummary,
  LESSON_STATE,
  DEFAULT_TUTORIAL_LESSONS,
  createTutorial,
  startLesson,
  completeLesson,
  calculateProgress,
  getLessons,
  searchLessons,
  toggleTutorialMode,
  getChecklist,
  createPremadeMap,
  createMapLibrary,
  addMapToLibrary,
  clearTable,
  saveTable,
  generateMapFromBag,
  FACTION_DECALS,
  createFactionDecal,
  getFactionIdentity,
  DEFAULT_SNAP_POINTS,
  createSnapPoint,
  createGrid,
  findNearestSnapPoint,
  NOSAVE_TAG,
  isNoSave,
  tagNoSave,
  untagNoSave,
  filterSaveablePieces,
  serializeAdvancedTools,
  deserializeAdvancedTools,
} from '../src/rules/advanced-tools.js';

describe('M1. Card Decks', () => {
  test('createDeck creates empty deck', () => {
    const deck = createDeck();
    assert.equal(deck.cards.length, 0);
    assert.equal(deck.hand.length, 0);
    assert.equal(deck.handSize, 5);
  });

  test('createDeck with cards', () => {
    const deck = createDeck({ cards: ['a', 'b', 'c'] });
    assert.equal(deck.cards.length, 3);
  });

  test('drawCard moves card to hand', () => {
    const deck = createDeck({ cards: ['a', 'b'] });
    const updated = drawCard(deck);
    assert.equal(updated.hand.length, 1);
    assert.equal(updated.cards.length, 1);
  });

  test('drawCard respects hand size limit', () => {
    const deck = createDeck({ cards: ['a', 'b', 'c', 'd', 'e', 'f'], handSize: 3 });
    let updated = deck;
    for (let i = 0; i < 5; i++) updated = drawCard(updated);
    assert.equal(updated.hand.length, 3);
  });

  test('drawCard recycles discard pile', () => {
    const deck = createDeck({ cards: ['a'], handSize: 5 });
    let updated = drawCard(deck);
    updated = discardCard(updated, 0);
    updated = drawCard(updated);
    assert.equal(updated.hand.length, 1);
  });

  test('drawCards draws multiple', () => {
    const deck = createDeck({ cards: ['a', 'b', 'c', 'd'] });
    const updated = drawCards(deck, 3);
    assert.equal(updated.hand.length, 3);
  });

  test('discardCard moves card from hand to discard', () => {
    const deck = createDeck({ cards: ['a', 'b'] });
    let updated = drawCard(deck);
    updated = discardCard(updated, 0);
    assert.equal(updated.hand.length, 0);
    assert.equal(updated.discard.length, 1);
  });

  test('recycleHand returns all hand cards', () => {
    const deck = createDeck({ cards: ['a', 'b', 'c'], handSize: 5 });
    let updated = drawCards(deck, 2);
    updated = recycleHand(updated);
    assert.equal(updated.hand.length, 0);
    assert.equal(updated.discard.length, 2);
  });

  test('getHand returns hand cards', () => {
    const deck = createDeck({ cards: ['a', 'b'] });
    const updated = drawCard(deck);
    assert.deepEqual(getHand(updated), ['a']);
  });

  test('coverCard hides card', () => {
    const deck = createDeck({ cards: ['a', 'b'] });
    let updated = drawCard(deck);
    updated = coverCard(updated, 0);
    assert.equal(updated.hand[0].covered, true);
  });

  test('uncoverCard reveals card', () => {
    const deck = createDeck({ cards: ['a', 'b'] });
    let updated = drawCard(deck);
    updated = coverCard(updated, 0);
    updated = uncoverCard(updated, 0);
    assert.equal(updated.hand[0], 'a');
  });

  test('getDeckStats returns correct counts', () => {
    const deck = createDeck({ cards: ['a', 'b', 'c'], handSize: 5 });
    let updated = drawCards(deck, 2);
    updated = discardCard(updated, 0);
    const stats = getDeckStats(updated);
    assert.equal(stats.total, 3);
    assert.equal(stats.inDeck, 1);
    assert.equal(stats.inHand, 1);
    assert.equal(stats.inDiscard, 1);
  });
});

describe('M2. Transports', () => {
  test('createTransport creates transport with defaults', () => {
    const transport = createTransport();
    assert.equal(transport.capacity, 4);
    assert.equal(transport.range, BOARDING_RANGE);
    assert.equal(transport.boarded.length, 0);
  });

  test('embark adds model', () => {
    const transport = createTransport();
    const updated = embark(transport, 'model1');
    assert.ok(updated.boarded.includes('model1'));
  });

  test('embark rejects duplicate', () => {
    const transport = createTransport();
    const first = embark(transport, 'model1');
    const second = embark(first, 'model1');
    assert.ok(second.embarkError);
  });

  test('embark rejects when at capacity', () => {
    const transport = createTransport({ capacity: 1 });
    const first = embark(transport, 'model1');
    const second = embark(first, 'model2');
    assert.ok(second.embarkError);
  });

  test('unload removes model', () => {
    const transport = createTransport();
    const embarked = embark(transport, 'model1');
    const unloaded = unload(embarked, 'model1');
    assert.equal(unloaded.boarded.length, 0);
  });

  test('getBoardingRange returns range', () => {
    const transport = createTransport({ range: 3 });
    assert.equal(getBoardingRange(transport), 3);
  });

  test('getBoardedModels returns boarded list', () => {
    const transport = createTransport();
    const embarked = embark(transport, 'm1');
    assert.deepEqual(getBoardedModels(embarked), ['m1']);
  });

  test('canBoard checks distance and capacity', () => {
    const transport = createTransport({ capacity: 2, range: 2 });
    assert.equal(canBoard(transport, {}, 1.5), true);
    assert.equal(canBoard(transport, {}, 3), false);
  });

  test('canBoard respects capacity', () => {
    const transport = createTransport({ capacity: 1 });
    const embarked = embark(transport, 'm1');
    assert.equal(canBoard(embarked, {}, 1), false);
  });
});

describe('M3. Replays', () => {
  test('createReplayer creates empty replay', () => {
    const replayer = createReplayer({ scenarioId: 'DA' });
    assert.equal(replayer.actions.length, 0);
    assert.equal(replayer.currentStep, 0);
    assert.equal(replayer.scenarioId, 'DA');
  });

  test('recordAction adds action', () => {
    const replayer = createReplayer();
    const updated = recordAction(replayer, { type: 'move', actor: 'model1', data: { to: [10, 10] } });
    assert.equal(updated.actions.length, 1);
    assert.equal(updated.actions[0].type, 'move');
    assert.equal(updated.actions[0].step, 1);
  });

  test('getCurrentAction returns first action', () => {
    const replayer = createReplayer();
    const updated = recordAction(replayer, { type: 'move', actor: 'm1' });
    const action = getCurrentAction(updated);
    assert.equal(action.type, 'move');
  });

  test('getCurrentAction returns null for empty replay', () => {
    const replayer = createReplayer();
    assert.equal(getCurrentAction(replayer), null);
  });

  test('nextStep advances', () => {
    const replayer = createReplayer();
    let updated = recordAction(replayer, { type: 'a', actor: 'm1' });
    updated = recordAction(updated, { type: 'b', actor: 'm1' });
    updated = nextStep(updated);
    assert.equal(updated.currentStep, 1);
  });

  test('nextStep does not exceed last step', () => {
    const replayer = createReplayer();
    let updated = recordAction(replayer, { type: 'a', actor: 'm1' });
    updated = nextStep(updated);
    updated = nextStep(updated);
    assert.equal(updated.currentStep, 0);
  });

  test('prevStep goes back', () => {
    const replayer = createReplayer();
    let updated = recordAction(replayer, { type: 'a', actor: 'm1' });
    updated = recordAction(updated, { type: 'b', actor: 'm1' });
    updated = jumpToStep(updated, 1);
    updated = prevStep(updated);
    assert.equal(updated.currentStep, 0);
  });

  test('prevStep does not go below 0', () => {
    const replayer = createReplayer();
    const updated = prevStep(replayer);
    assert.equal(updated.currentStep, 0);
  });

  test('jumpToStep clamps to valid range', () => {
    const replayer = createReplayer();
    let updated = recordAction(replayer, { type: 'a', actor: 'm1' });
    updated = recordAction(updated, { type: 'b', actor: 'm1' });
    updated = jumpToStep(updated, 5);
    assert.equal(updated.currentStep, 1);
    updated = jumpToStep(updated, -1);
    assert.equal(updated.currentStep, 0);
  });

  test('resetReplay goes to beginning', () => {
    const replayer = createReplayer();
    let updated = recordAction(replayer, { type: 'a', actor: 'm1' });
    updated = recordAction(updated, { type: 'b', actor: 'm1' });
    updated = jumpToStep(updated, 1);
    updated = resetReplay(updated);
    assert.equal(updated.currentStep, 0);
  });

  test('getReplaySummary returns stats', () => {
    const replayer = createReplayer({ scenarioId: 'DA', teams: ['red', 'blue'] });
    let updated = recordAction(replayer, { type: 'a', actor: 'm1' });
    updated = recordAction(updated, { type: 'b', actor: 'm2' });
    const summary = getReplaySummary(updated);
    assert.equal(summary.totalActions, 2);
    assert.equal(summary.scenarioId, 'DA');
    assert.deepEqual(summary.teams, ['red', 'blue']);
  });
});

describe('M4. Tutorials', () => {
  test('DEFAULT_TUTORIAL_LESSONS has 60 lessons', () => {
    assert.equal(DEFAULT_TUTORIAL_LESSONS.length, 60);
  });

  test('DEFAULT_TUTORIAL_LESSONS has 20 basic', () => {
    const basic = DEFAULT_TUTORIAL_LESSONS.filter(l => l.category === 'basic');
    assert.equal(basic.length, 20);
  });

  test('DEFAULT_TUTORIAL_LESSONS has 40 advanced', () => {
    const advanced = DEFAULT_TUTORIAL_LESSONS.filter(l => l.category === 'advanced');
    assert.equal(advanced.length, 40);
  });

  test('createTutorial creates system with all lessons', () => {
    const tutorial = createTutorial();
    assert.equal(tutorial.lessons.length, 60);
    assert.equal(tutorial.progress, 0);
    assert.equal(tutorial.mode, 'advanced');
  });

  test('createTutorial accepts minimal mode', () => {
    const tutorial = createTutorial({ mode: 'minimal' });
    assert.equal(tutorial.mode, 'minimal');
  });

  test('startLesson sets lesson to in_progress', () => {
    const tutorial = createTutorial();
    const updated = startLesson(tutorial, 'B01');
    const lesson = updated.lessons.find(l => l.id === 'B01');
    assert.equal(lesson.state, LESSON_STATE.IN_PROGRESS);
  });

  test('completeLesson sets lesson to completed', () => {
    const tutorial = createTutorial();
    const updated = completeLesson(tutorial, 'B01');
    const lesson = updated.lessons.find(l => l.id === 'B01');
    assert.equal(lesson.state, LESSON_STATE.COMPLETED);
  });

  test('completeLesson updates progress', () => {
    const tutorial = createTutorial();
    const updated = completeLesson(tutorial, 'B01');
    assert.ok(updated.progress > 0);
  });

  test('calculateProgress returns 0 for empty', () => {
    assert.equal(calculateProgress([]), 0);
  });

  test('calculateProgress returns 100 when all done', () => {
    const lessons = DEFAULT_TUTORIAL_LESSONS.map(l => ({ ...l, state: LESSON_STATE.COMPLETED }));
    assert.equal(calculateProgress(lessons), 100);
  });

  test('getLessons filters by category', () => {
    const tutorial = createTutorial();
    const basic = getLessons(tutorial, 'basic');
    assert.equal(basic.length, 20);
    const advanced = getLessons(tutorial, 'advanced');
    assert.equal(advanced.length, 40);
  });

  test('getLessons returns all when no category', () => {
    const tutorial = createTutorial();
    assert.equal(getLessons(tutorial).length, 60);
  });

  test('searchLessons finds by title', () => {
    const tutorial = createTutorial();
    const results = searchLessons(tutorial, 'dice');
    assert.ok(results.length > 0);
    assert.ok(results.every(l => l.title.toLowerCase().includes('dice') || l.id.toLowerCase().includes('dice')));
  });

  test('searchLessons finds by ID', () => {
    const tutorial = createTutorial();
    const results = searchLessons(tutorial, 'B01');
    assert.equal(results.length, 1);
    assert.equal(results[0].id, 'B01');
  });

  test('searchLessons returns all for empty query', () => {
    const tutorial = createTutorial();
    assert.equal(searchLessons(tutorial, '').length, 60);
  });

  test('toggleTutorialMode switches modes', () => {
    const tutorial = createTutorial({ mode: 'minimal' });
    const updated = toggleTutorialMode(tutorial);
    assert.equal(updated.mode, 'advanced');
  });

  test('toggleTutorialMode accepts explicit mode', () => {
    const tutorial = createTutorial({ mode: 'minimal' });
    const updated = toggleTutorialMode(tutorial, 'advanced');
    assert.equal(updated.mode, 'advanced');
  });

  test('getChecklist returns lesson checklist', () => {
    const tutorial = createTutorial();
    const checklist = getChecklist(tutorial);
    assert.equal(checklist.length, 60);
    assert.ok(checklist[0].completed === false);
  });
});

describe('M5. Premade Maps', () => {
  test('createPremadeMap creates map', () => {
    const map = createPremadeMap({ id: 'm1', name: 'Test' });
    assert.equal(map.id, 'm1');
    assert.equal(map.name, 'Test');
    assert.equal(map.tableWidth, 48);
  });

  test('createMapLibrary creates empty library', () => {
    const lib = createMapLibrary();
    assert.equal(lib.maps.length, 0);
  });

  test('addMapToLibrary adds map', () => {
    const lib = createMapLibrary();
    const map = createPremadeMap({ id: 'm1', name: 'Test' });
    const updated = addMapToLibrary(lib, map);
    assert.equal(updated.maps.length, 1);
  });

  test('addMapToLibrary does not duplicate', () => {
    const lib = createMapLibrary();
    const map = createPremadeMap({ id: 'm1', name: 'Test' });
    addMapToLibrary(lib, map);
    addMapToLibrary(lib, map);
    assert.equal(lib.maps.length, 1);
  });

  test('clearTable returns empty array', () => {
    const pieces = [{ id: 1 }, { id: 2 }];
    assert.deepEqual(clearTable(pieces), []);
  });

  test('saveTable creates map from pieces', () => {
    const pieces = [
      { id: 't1', kind: 'terrain', isTerrain: true },
      { id: 'o1', isObjective: true },
      { id: 'n1', kind: 'token' },
    ];
    const map = saveTable({ pieces, name: 'My Map' });
    assert.equal(map.name, 'My Map');
    assert.ok(map.terrainPieces.includes('t1'));
    assert.ok(map.objectiveMarkers.includes('o1'));
    assert.ok(!map.terrainPieces.includes('n1'));
  });

  test('generateMapFromBag creates map from bag contents', () => {
    const bagContents = [{ id: 't1' }, { id: 't2' }];
    const map = generateMapFromBag(bagContents);
    assert.equal(map.terrainPieces.length, 2);
    assert.ok(map.tags.includes('generated'));
  });
});

describe('M6. Faction Decals', () => {
  test('FACTION_DECALS has all 10 factions', () => {
    assert.equal(Object.keys(FACTION_DECALS).length, 10);
  });

  test('createFactionDecal creates decal', () => {
    const decal = createFactionDecal('pano');
    assert.equal(decal.faction, 'pano');
    assert.equal(decal.name, 'PanOceania');
    assert.equal(decal.markings, true);
  });

  test('createFactionDecal rejects unknown faction', () => {
    assert.throws(() => createFactionDecal('unknown'));
  });

  test('getFactionIdentity returns identity', () => {
    const identity = getFactionIdentity('pano');
    assert.equal(identity.felt, FACTION_DECALS.pano.colour);
    assert.equal(identity.accent, FACTION_DECALS.pano.accent);
  });

  test('getFactionIdentity rejects unknown faction', () => {
    assert.throws(() => getFactionIdentity('unknown'));
  });
});

describe('M7. Snap Points and Grid', () => {
  test('DEFAULT_SNAP_POINTS has 9 points', () => {
    assert.equal(DEFAULT_SNAP_POINTS.length, 9);
  });

  test('createSnapPoint creates point', () => {
    const sp = createSnapPoint({ id: 'sp1', x: 10, y: 20 });
    assert.equal(sp.x, 10);
    assert.equal(sp.y, 20);
  });

  test('createGrid creates default grid', () => {
    const grid = createGrid();
    assert.equal(grid.size, 4);
    assert.equal(grid.opacity, 0.53);
    assert.equal(grid.snapping, false);
  });

  test('createGrid accepts custom options', () => {
    const grid = createGrid({ size: 2, opacity: 0.8, snapping: true });
    assert.equal(grid.size, 2);
    assert.equal(grid.opacity, 0.8);
    assert.equal(grid.snapping, true);
  });

  test('findNearestSnapPoint finds closest', () => {
    const points = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 }];
    const nearest = findNearestSnapPoint(points, { x: 1, y: 0 });
    assert.equal(nearest.id, 'a');
  });

  test('findNearestSnapPoint returns null for empty', () => {
    assert.equal(findNearestSnapPoint([], { x: 1, y: 1 }), null);
  });
});

describe('M8. NoSave Handling', () => {
  test('isNoSave detects NoSave tag', () => {
    assert.equal(isNoSave({ tags: ['NoSave'] }), true);
  });

  test('isNoSave detects noSave flag', () => {
    assert.equal(isNoSave({ noSave: true }), true);
  });

  test('isNoSave returns false for normal piece', () => {
    assert.equal(isNoSave({ tags: ['other'] }), false);
    assert.equal(isNoSave({}), false);
  });

  test('tagNoSave adds NoSave tag', () => {
    const piece = tagNoSave({ tags: ['other'] });
    assert.equal(isNoSave(piece), true);
    assert.ok(piece.tags.includes('NoSave'));
  });

  test('tagNoSave does not duplicate tag', () => {
    const piece = tagNoSave({ tags: ['NoSave'] });
    assert.equal(piece.tags.filter(t => t === 'NoSave').length, 1);
  });

  test('untagNoSave removes NoSave tag', () => {
    const piece = untagNoSave({ tags: ['NoSave', 'other'] });
    assert.equal(isNoSave(piece), false);
    assert.ok(!piece.tags.includes('NoSave'));
    assert.ok(piece.tags.includes('other'));
  });

  test('filterSaveablePieces excludes NoSave pieces', () => {
    const pieces = [
      { id: 1, tags: ['NoSave'] },
      { id: 2, tags: [] },
      { id: 3, noSave: true },
      { id: 4 },
    ];
    const saveable = filterSaveablePieces(pieces);
    assert.equal(saveable.length, 2);
    assert.ok(saveable.find(p => p.id === 2));
    assert.ok(saveable.find(p => p.id === 4));
  });

  test('serialize/deserialize advanced tools', () => {
    const state = {
      decks: [createDeck({ cards: ['a'] })],
      transports: [createTransport()],
      replayer: createReplayer(),
      tutorial: createTutorial(),
      mapLibrary: createMapLibrary(),
    };
    const ser = serializeAdvancedTools(state);
    const deser = deserializeAdvancedTools(ser);
    assert.equal(deser.decks.length, 1);
    assert.equal(deser.transports.length, 1);
    assert.ok(deser.replayer);
    assert.ok(deser.tutorial);
  });

  test('deserialize handles null state', () => {
    const result = deserializeAdvancedTools(null);
    assert.equal(result.decks.length, 0);
  });
});
