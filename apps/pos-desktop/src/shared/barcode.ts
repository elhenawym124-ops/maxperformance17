/** Code 128, so a receipt can be scanned back in for a return. */

const WIDTHS = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 '
  + '223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 '
  + '132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 '
  + '312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 '
  + '241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 '
  + '411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ');
const TO_C = 99;
const TO_B = 100;
const START_B = 104;
const START_C = 105;
const STOP = 106;

/** Symbol numbers, check digit included. Runs of six or more digits go two to a symbol. */
export function code128(text: string): number[] {
  const symbols: number[] = [];
  let pairs = false;
  for (let at = 0; at < text.length;) {
    const digits = /^\d*/.exec(text.slice(at))?.[0].length ?? 0;
    const wantPairs: boolean = pairs ? digits >= 2 : digits >= 6 && digits % 2 === 0;
    if (!symbols.length) symbols.push(wantPairs ? START_C : START_B);
    else if (wantPairs !== pairs) symbols.push(wantPairs ? TO_C : TO_B);
    pairs = wantPairs;
    symbols.push(pairs ? Number(text.slice(at, at + 2)) : text.charCodeAt(at) - 32);
    at += pairs ? 2 : 1;
  }
  const check = symbols.reduce((sum, symbol, index) => sum + symbol * Math.max(1, index), 0) % 103;
  return [...symbols, check, STOP];
}

/** Bars as an SVG path, one unit per module. */
export function barcodePath(text: string): { path: string; width: number } {
  let x = 0;
  let path = '';
  for (const symbol of code128(text)) {
    [...WIDTHS[symbol]].forEach((width, index) => {
      if (index % 2 === 0) path += `M${x} 0h${width}v1h-${width}z`;
      x += Number(width);
    });
  }
  return { path, width: x };
}

/** Two printer dots per module at 203 dpi: the narrowest a thermal head prints cleanly. */
export const MODULE_MM = 0.25;

export function barcodeSvg(text: string, maxWidthMm: number, heightMm = 10): string {
  if (!/^[\x20-\x7e]+$/.test(text)) return '';
  const { path, width } = barcodePath(text);
  const mm = width * MODULE_MM;
  if (mm > maxWidthMm) return '';
  return `<svg width="${mm}mm" height="${heightMm}mm" viewBox="0 0 ${width} 1" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="${path}"/></svg>`;
}
