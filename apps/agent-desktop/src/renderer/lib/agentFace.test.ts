import { expect, it } from 'vitest';
import { facesOf } from './agentFace';

const team = ['CEO', 'SHIPPING', 'ORDER_CONFIRMATION', 'COMPETITOR', 'SUPPORT', 'SOMETHING_NEW', 'CEO', 'MEDIA_BUYER'].map((role, i) => ({ id: `a${i}`, role }));

it('gives a team of eight eight different colours and shapes, whatever the order', () => {
  const faces = facesOf(team);
  expect(new Set([...faces.values()].map(({ hue }) => hue)).size).toBe(8);
  expect(new Set([...faces.values()].map(({ shape }) => shape)).size).toBe(8);
  expect(facesOf([...team].reverse())).toEqual(faces);
});

it('leaves everyone as they were when an agent joins', () => {
  const before = facesOf(team);
  const after = facesOf([...team, { id: 'b', role: 'HOTEL' }]);
  for (const [id, face] of before) expect(after.get(id)).toEqual(face);
});
