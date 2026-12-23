import type { MicrogameId } from '../../../shared/games/woochaware';
import { catchEggs, dodge, maze, pickNose, pull, saw, scan, scrub, shade, slice, sneak, trace, twirl, zip } from './dragging';
import type { MicrogameImpl } from './engine';
import { balance, dial, drive, ketchup, level, roll, search, ski, spoon, tea } from './moving';
import { cut, knees, nod, noon, pancake, pickup } from './posing';
import { answer, bounce, cannon, flip, jump, odd, pour, pump, stack, swat, targets } from './tapping';

/** How to play and draw every microgame in shared/games/woochaware.ts. Add new ones in both places. The TV draws from these too. */
export const MICROGAME_IMPLS: Record<MicrogameId, MicrogameImpl> = {
  swat,
  pump,
  pour,
  pull,
  slice,
  trace,
  answer,
  sneak,
  catch: catchEggs,
  scrub,
  twirl,
  saw,
  jump,
  bounce,
  maze,
  odd,
  targets,
  flip,
  stack,
  shade,
  dodge,
  cannon,
  scan,
  pick: pickNose,
  zip,
  roll,
  balance,
  level,
  search,
  ski,
  drive,
  tea,
  dial,
  ketchup,
  spoon,
  pancake,
  knees,
  nod,
  pickup,
  noon,
  cut,
};
