#!/usr/bin/env node
/**
 * How many runners a run's tests need: node tools/test_shards/plan.mjs <most>, printed. Asked once, by the workflow's
 * plan-shards job (app.config.json "ci.testShards.plan"); each runner then works out the same list itself (sequencer.ts).
 */
import { createVitest } from 'vitest/node';
import { toRun } from './affected.ts';
import { runnersFor } from './deal.ts';
import measured from './seconds.json' with { type: 'json' };

const most = Number(process.argv[2]);
if (!Number.isInteger(most) || most < 1) throw new Error('plan.mjs needs the most runners it may ask for');
// Only the number goes to stdout: what toRun says about the change goes to the job's log.
console.log = console.error;
const vitest = await createVitest('test', { watch: false });
const root = `${vitest.config.root}/`;
const names = (await vitest.globTestSpecifications()).map((s) => s.moduleId.slice(root.length));
await vitest.close();
if (!names.length) throw new Error('no test files found');
process.stdout.write(String(runnersFor(toRun(names), most, measured.seconds)));
process.exit(0);
