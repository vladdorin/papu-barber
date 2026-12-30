// Scorurile Papu Run care așteaptă trimiterea (vezi ../pending.js)
import { createPending } from '../pending';

const q = createPending('papu-run-pending-v1');

export const loadPending = q.load;
export const addPending = q.add;
export const flushPending = q.flush;
