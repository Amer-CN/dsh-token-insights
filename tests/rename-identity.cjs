/* Brand/package/module boundaries; never accesses a real DSH profile. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');

(async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'dsh-token-insights', 'the installable package must use the approved new identity');
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-alpha.1'], 'compatible', 'the current installed DSH is explicitly marked after its runtime gate passes');
  let factory;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/client.js'), 'utf8'), {
    window: { __ModuleLoader__: { load(def) { factory = def; } } },
  });
  assert.equal(factory.id, 'dsh-token-insights', 'DSH must be able to resolve the client by the package name');
  const slots = [];
  factory.factory((name) => {
    assert.equal(name, 'react');
    return { createElement: (...args) => args };
  }).apply({ effect() {}, slots: { inject(_, fn) { fn(); }, register(spec) { slots.push(spec); } } });
  assert.equal(slots.find(row => row.name === 'sidebar.panellist').id, 'dsh-usage-stats');
  assert.equal(slots.find(row => row.name === 'main').key, 'dsh-usage-stats');
  for (const language of ['zh', 'en']) {
    const meta = JSON.parse(fs.readFileSync(path.join(root, `locale/${language}.json`), 'utf8')).meta;
    assert.doesNotMatch(JSON.stringify(meta), /zcode/i);
    assert.equal(meta.title, language === 'zh' ? '用量洞察' : 'Token Insights');
  }
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const product = fs.readFileSync(path.join(root, 'PRODUCT.md'), 'utf8');
  const design = fs.readFileSync(path.join(root, 'DESIGN.md'), 'utf8');
  assert.match(readme, /text=dsh-token-insights/, 'current product header uses the new brand');
  assert.ok(readme.includes('Version-v' + pkg.version + '-'), 'README version badge follows the installable package version');
  assert.ok(readme.includes('从 GitHub 安装用量洞察（v' + pkg.version + '）：'), 'GitHub installation section names the package version it installs');
  assert.ok(readme.includes('如 `v' + pkg.version + '`'), 'version-check explanation uses a current version example');
  assert.ok(readme.includes('dsh plugin --profile web add github:Amer-CN/' + pkg.name), 'install docs use the current GitHub repository');
  assert.ok(readme.includes('npm view ' + pkg.name + ' version --registry=https://registry.npmjs.org/'), 'registry check uses the current package');
  assert.match(readme, /raw\.githubusercontent\.com\/Amer-CN\/dsh-plugins\/main\/plugin-market\.json/, 'market docs point at the canonical personal collection');
  assert.doesNotMatch(readme, /zcode-usage-stats@0\.4\.0/, 'current install instructions do not route new users to the retired package');
  assert.match(product, /^# dsh-token-insights/m);
  assert.match(design, /^name: dsh-token-insights$/m);
  assert.match(design, /^# Design System: dsh-token-insights$/m);
  const core = await import(pathToFileURL(path.join(root, 'lib/version-core.mjs')).href);
  assert.equal(core.updatePrompt('0.4.1'), '我的 DSH 里装了 dsh-token-insights 插件，帮我把它更新到 v0.4.1（仓库 https://github.com/Amer-CN/dsh-token-insights）');
  console.log('rename-identity: PASS (package loader, stable slots, locale, update destination)');
})().catch(error => { console.error(error); process.exitCode = 1; });
