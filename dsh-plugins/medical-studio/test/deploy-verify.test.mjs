import assert from 'node:assert/strict';
import test from 'node:test';
import { probeProductionHealth, verifyDeployment } from '../lib/deploy-verify.mjs';

const SHA = '383763b6f70efa3ffef313936a1ff51df55f1005';

function healthFetch(payload, status = 200) {
  return async () => ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(payload) });
}

function ghList(runs) {
  return async (argv) => {
    if (argv[0] === 'run' && argv[1] === 'list') return JSON.stringify(runs);
    throw new Error('unexpected gh call: ' + argv.join(' '));
  };
}

test('deploy: a successful run and a ready health endpoint prove delivery', async () => {
  const result = await verifyDeployment({
    sha: SHA,
    productionUrl: 'https://optimus.carabin.workers.dev',
    runGh: ghList([{ databaseId: 42, headSha: SHA, status: 'completed', conclusion: 'success', url: 'https://example.invalid/run', createdAt: '2026-12-13T00:00:00Z' }]),
    fetchImpl: healthFetch({ ready: true, database: { reachable: true } }),
  });
  assert.equal(result.status, 'deployed');
  assert.equal(result.sha, SHA);
  assert.equal(result.health.ok, true);
  assert.equal(result.run.databaseId, 42);
});

test('deploy: a failed run is not live, an unready production is unhealthy', async () => {
  const failed = await verifyDeployment({
    sha: SHA,
    runGh: ghList([{ databaseId: 1, headSha: SHA, status: 'completed', conclusion: 'failure' }]),
    fetchImpl: healthFetch({ ready: true, database: { reachable: true } }),
  });
  assert.equal(failed.status, 'failed');

  const unhealthy = await verifyDeployment({
    sha: SHA,
    runGh: ghList([{ databaseId: 2, headSha: SHA, status: 'completed', conclusion: 'success' }]),
    fetchImpl: healthFetch({ ready: false, database: { reachable: false } }),
  });
  assert.equal(unhealthy.status, 'unhealthy');
  assert.equal(unhealthy.health.ok, false);
});

test('deploy: an in-progress run is pending, then deployed after a bounded wait', async () => {
  let clock = 0;
  const pending = await verifyDeployment({
    sha: SHA,
    runGh: ghList([{ databaseId: 3, headSha: SHA, status: 'in_progress', conclusion: null }]),
    fetchImpl: healthFetch({ ready: true, database: { reachable: true } }),
    now: () => clock,
  });
  assert.equal(pending.status, 'pending');

  let listed = false;
  const waiting = await verifyDeployment({
    sha: SHA,
    waitSeconds: 60,
    runGh: async (argv) => {
      if (argv[0] === 'run' && argv[1] === 'list') {
        listed = true;
        return JSON.stringify([{ databaseId: 4, headSha: SHA, status: 'in_progress', conclusion: null }]);
      }
      if (argv[0] === 'run' && argv[1] === 'view') {
        return JSON.stringify({ databaseId: 4, headSha: SHA, status: 'completed', conclusion: 'success' });
      }
      throw new Error('unexpected gh call');
    },
    fetchImpl: healthFetch({ ready: true, database: { reachable: true } }),
    sleep: async (ms) => { clock += ms; },
    now: () => clock,
  });
  assert.equal(listed, true);
  assert.equal(waiting.status, 'deployed');
});

test('deploy: unknown commit, invalid sha and non-HTTPS URL are refused', async () => {
  const notFound = await verifyDeployment({
    sha: 'deadbee',
    runGh: ghList([{ databaseId: 1, headSha: SHA, status: 'completed', conclusion: 'success' }]),
    fetchImpl: healthFetch({ ready: true, database: { reachable: true } }),
  });
  assert.equal(notFound.status, 'not-found');

  await assert.rejects(verifyDeployment({ sha: '../../etc' }), /DEPLOY_SHA_INVALID/);
  await assert.rejects(
    verifyDeployment({ sha: SHA, productionUrl: 'http://optimus.carabin.workers.dev', runGh: ghList([]) }),
    /DEPLOY_URL_INVALID/,
  );
});

test('deploy: an unreachable health endpoint fails closed', async () => {
  const health = await probeProductionHealth('https://optimus.carabin.workers.dev', async () => {
    throw new Error('network down');
  });
  assert.equal(health.ok, false);
  assert.match(health.error, /network down/);
});
