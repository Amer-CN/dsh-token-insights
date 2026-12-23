const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');

function run(command, args, cwd, extra = {}) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', windowsHide: true, ...extra });
  if (result.error || result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed: ${result.error?.message || result.stderr}`);
  return result.stdout.trim();
}

function runAsync(command, args, cwd, extra = {}) {
  const stdoutPath = path.join(os.tmpdir(), `dsh-market-bridge-${process.pid}-${Date.now()}-out.log`);
  const stderrPath = stdoutPath.replace(/-out\.log$/, '-err.log');
  const stdoutFd = fs.openSync(stdoutPath, 'w');
  const stderrFd = fs.openSync(stderrPath, 'w');
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, windowsHide: true, stdio: ['ignore', stdoutFd, stderrFd], ...extra });
    child.once('error', reject);
    child.once('close', status => {
      fs.closeSync(stdoutFd);
      fs.closeSync(stderrFd);
      const stdout = fs.readFileSync(stdoutPath, 'utf8');
      const stderr = fs.readFileSync(stderrPath, 'utf8');
      fs.rmSync(stdoutPath, { force: true });
      fs.rmSync(stderrPath, { force: true });
      resolve({ status, stdout, stderr });
    });
  });
}

(async () => {
  const server = http.createServer((request, response) => {
    if (request.url === '/zcode-usage-stats/0.4.1') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ name: 'zcode-usage-stats', version: '0.4.1' }));
    } else {
      response.writeHead(404);
      response.end('{}');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const registry = `http://127.0.0.1:${server.address().port}/`;
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-market-bridge-'));
  try {
    fs.mkdirSync(path.join(directory, 'scripts'));
    for (const file of ['market-bridge.mjs', 'release-core.mjs']) {
      fs.copyFileSync(path.join(root, 'scripts', file), path.join(directory, 'scripts', file));
    }
    fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ name: 'dsh-token-insights', version: '0.4.0', engines: { dsh: '>=0.2.1-rc.1' } }) + '\n');
    const oldEntry = { name: 'zcode-usage-stats', versions: [
      { version: '0.4.0', source: { type: 'git', url: 'https://github.com/Amer-CN/zcode-usage-stats.git', commit: 'f0aeccc0719fa5df5c834af22672f3d155e39da4' } },
    ] };
    fs.writeFileSync(path.join(directory, 'plugin-market.json'), JSON.stringify({ plugins: [oldEntry] }, null, 2) + '\n');
    run('git', ['init', '--initial-branch=main'], directory);
    run('git', ['config', 'user.name', 'Market Test'], directory);
    run('git', ['config', 'user.email', 'market-test@example.invalid'], directory);
    run('git', ['add', '.'], directory);
    run('git', ['commit', '-m', 'market fixture'], directory);
    const original = fs.readFileSync(path.join(directory, 'plugin-market.json'), 'utf8');
    const environment = { env: { ...process.env, DSH_NPM_REGISTRY_URL: registry } };
    const script = path.join(directory, 'scripts', 'market-bridge.mjs');
    const dryRun = await runAsync(process.execPath, [script, '0.4.1', '--dry-run'], directory, environment);
    assert.equal(dryRun.status, 0, dryRun.stderr || dryRun.stdout);
    assert.match(dryRun.stdout, /zcode-usage-stats@0\.4\.1 from npm/);
    assert.equal(fs.readFileSync(path.join(directory, 'plugin-market.json'), 'utf8'), original, 'dry-run leaves index bytes unchanged');
    assert.equal(run('git', ['status', '--porcelain'], directory), '', 'dry-run leaves clean repo');
    const unpublished = await runAsync(process.execPath, [script, '0.4.2', '--dry-run'], directory, environment);
    assert.notEqual(unpublished.status, 0, 'an unpublished bridge version cannot be inserted into the market');
    assert.match(unpublished.stderr, /is not published/);
    assert.equal(fs.readFileSync(path.join(directory, 'plugin-market.json'), 'utf8'), original, 'registry preflight failure leaves index untouched');

    const update = await runAsync(process.execPath, [script, '0.4.1'], directory, environment);
    assert.equal(update.status, 0, update.stderr || update.stdout);
    const market = JSON.parse(fs.readFileSync(path.join(directory, 'plugin-market.json'), 'utf8'));
    assert.deepEqual(market.plugins[0].versions.map(item => item.version), ['0.4.1', '0.4.0']);
    assert.deepEqual(market.plugins[0].versions[0].source, { type: 'npm', registry });
    assert.equal(market.plugins[0].versions[1].source.commit, oldEntry.versions[0].source.commit);
    assert.equal(run('git', ['status', '--porcelain'], directory), '', 'market update is committed');
    console.log('market-bridge-script: PASS (npm preflight/rejection, non-mutating dry-run, legacy history and commit)');
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(directory, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
