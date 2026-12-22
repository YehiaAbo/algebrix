// A picture is of numbers: the letters it isn't about stand for some, and say which. Pure.
import { CONSTS, Node, symbols } from '../engine/ast';

const LIKE: Record<string, number> = { a: 2, c: 2, m: 2, p: 2, B: 2 };
/** a value for every letter of n but these */
export const given = (n: Node, but: string[]): Record<string, number> => Object.fromEntries(symbols(n).filter(s => !but.includes(s) && !(s in CONSTS)).map(s => [s, LIKE[s] ?? 1]));
/** "a = 2, b = 1" */
export const said = (values: Record<string, number>): string => Object.entries(values).map(([k, v]) => `${k} = ${v}`).join(', ');
