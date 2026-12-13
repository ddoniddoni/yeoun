import { RETIRED_FILTER_IDS, SELECTABLE_FILTERS } from '../../src/domain/filters/cameraSettings';
import { adjacentFilterId, claimsHorizontalSwipe, swipeDirection } from '../../src/domain/filters/filterNavigation';

test('only a clearly sideways drag is claimed, leaving taps and vertical scrolling alone', () => {
  expect(claimsHorizontalSwipe(0, 0)).toBe(false);
  expect(claimsHorizontalSwipe(12, 0)).toBe(false);
  expect(claimsHorizontalSwipe(13, 0)).toBe(true);
  expect(claimsHorizontalSwipe(-30, 10)).toBe(true);
  expect(claimsHorizontalSwipe(30, 25)).toBe(false);
  expect(claimsHorizontalSwipe(4, 60)).toBe(false);
});

test('a long drag or a short quick flick changes the look; leftward is next', () => {
  expect(swipeDirection(-56, 0, 0)).toBe('next');
  expect(swipeDirection(56, 0, 0)).toBe('previous');
  expect(swipeDirection(-55, 0, 0.1)).toBeUndefined();
  expect(swipeDirection(-24, 0, -0.4)).toBe('next');
  expect(swipeDirection(30, 4, 0.9)).toBe('previous');
  expect(swipeDirection(-23, 0, -2)).toBeUndefined();
});

test('diagonal, vertical and non-finite gestures never change the look', () => {
  expect(swipeDirection(-80, 60, -1)).toBeUndefined();
  expect(swipeDirection(0, 120, 0)).toBeUndefined();
  for (const value of [NaN, Infinity]) {
    expect(swipeDirection(value, 0, 0)).toBeUndefined();
    expect(swipeDirection(-80, value, 0)).toBeUndefined();
    expect(swipeDirection(-80, 0, value)).toBeUndefined();
  }
});

test('neighbours follow the strip order and the list does not wrap', () => {
  const ids = SELECTABLE_FILTERS.map(filter => filter.id);
  expect(adjacentFilterId('original', 'previous')).toBeUndefined();
  expect(adjacentFilterId('original', 'next')).toBe(ids[1]);
  expect(adjacentFilterId(ids[ids.length - 1]!, 'next')).toBeUndefined();
  for (let index = 1; index < ids.length; index += 1) {
    expect(adjacentFilterId(ids[index]!, 'previous')).toBe(ids[index - 1]);
    expect(adjacentFilterId(ids[index - 1]!, 'next')).toBe(ids[index]);
  }
});

test('a retired look sits after the list: swiping back returns to the last listed look', () => {
  const last = SELECTABLE_FILTERS[SELECTABLE_FILTERS.length - 1]!.id;
  for (const id of RETIRED_FILTER_IDS) {
    expect(adjacentFilterId(id, 'previous')).toBe(last);
    expect(adjacentFilterId(id, 'next')).toBeUndefined();
  }
});
