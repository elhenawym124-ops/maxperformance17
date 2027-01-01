'use strict';

/** What the packer has to do, line by line: put back, take out, put in, and what changed on the paper. */

const text = (value) => (value === null || value === undefined ? '' : String(value).trim());
const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

const toLine = (item) => {
  const meta = item?.metadata && typeof item.metadata === 'object' ? item.metadata : {};
  return {
    productId: text(item?.productId) || null,
    name: text(item?.productName || item?.name) || 'منتج',
    color: text(item?.productColor ?? item?.color ?? meta.color) || null,
    size: text(item?.productSize ?? item?.size ?? meta.size) || null,
    image: text(item?.productImage || item?.image || meta.image) || null,
    quantity: Math.max(1, parseInt(item?.quantity, 10) || 1),
  };
};

const keyOf = (line) => [line.productId || line.name, line.color || '', line.size || ''].join('|').toLowerCase();

const collect = (items) => {
  const map = new Map();
  for (const line of (Array.isArray(items) ? items : []).map(toLine)) {
    const known = map.get(keyOf(line));
    if (known) known.quantity += line.quantity;
    else map.set(keyOf(line), { ...line });
  }
  return map;
};

const piecesToReturn = (items) => [...collect(items).values()].map((line) => ({ op: 'return', ...line }));

const pieceChanges = (oldItems, newItems) => {
  const before = collect(oldItems);
  const after = collect(newItems);
  const out = [];
  const into = [];
  for (const [key, line] of before) {
    const left = line.quantity - (after.get(key)?.quantity || 0);
    if (left > 0) out.push({ op: 'remove', ...line, quantity: left });
  }
  for (const [key, line] of after) {
    const extra = line.quantity - (before.get(key)?.quantity || 0);
    if (extra > 0) into.push({ op: 'add', ...line, quantity: extra });
  }
  return [...out, ...into];
};

const paperChange = (label, from, to) => ({ op: 'paper', label, from: text(from) || null, to: text(to) || null });

const totalChanges = (order, payload) => {
  if (payload?.total === undefined || payload.total === null) return [];
  return money(order.total) === money(payload.total)
    ? []
    : [paperChange('المبلغ', money(order.total), money(payload.total))];
};

module.exports = { piecesToReturn, pieceChanges, paperChange, totalChanges };
