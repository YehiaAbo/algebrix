// What e does with a number that is written the long way round. Pure. A product of sines at fractions of a
// turn, or roots inside roots, has a short exact value, and these are the steps to it.
import { Eq } from './ast';
import { Checked } from './moves';
import { exactTrigSteps } from './exacttrig';
import { exactRootSteps } from './surds';

export const exactSteps = (e: Eq, sel: string | null = null): Checked[] | null => exactTrigSteps(e, sel) ?? exactRootSteps(e);
