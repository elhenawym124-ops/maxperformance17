'use strict';

const { parseVariations, pickVariation } = require('../utils/commentReplyVariations');

describe('commentReplyVariations', () => {
  describe('parseVariations', () => {
    it('parses the JSON string form stored by the settings endpoint', () => {
      expect(parseVariations('["شكراً لك","سنتواصل معك"]')).toEqual(['شكراً لك', 'سنتواصل معك']);
    });

    it('accepts a real array and trims/drops empty entries', () => {
      expect(parseVariations(['  أهلاً  ', '', '   ', null, 'ثانياً'])).toEqual(['أهلاً', 'ثانياً']);
    });

    it('treats a plain non-JSON string as a single variation', () => {
      expect(parseVariations('رد واحد فقط')).toEqual(['رد واحد فقط']);
    });

    it('returns an empty list for empty input', () => {
      expect(parseVariations(null)).toEqual([]);
      expect(parseVariations(undefined)).toEqual([]);
      expect(parseVariations('')).toEqual([]);
      expect(parseVariations('   ')).toEqual([]);
      expect(parseVariations('[]')).toEqual([]);
    });

    it('does not throw on malformed JSON that starts with a bracket', () => {
      expect(parseVariations('["broken"')).toEqual(['["broken"']);
    });
  });

  describe('pickVariation', () => {
    const list = ['one', 'two', 'three'];

    it('rotates by index and wraps around', () => {
      expect(pickVariation(list, 0)).toBe('one');
      expect(pickVariation(list, 1)).toBe('two');
      expect(pickVariation(list, 3)).toBe('one');
      expect(pickVariation(list, 7)).toBe('two');
    });

    it('is safe for empty or missing lists', () => {
      expect(pickVariation([], 2)).toBeNull();
      expect(pickVariation(null, 0)).toBeNull();
      expect(pickVariation(list, -1)).toBe('one');
    });
  });
});
