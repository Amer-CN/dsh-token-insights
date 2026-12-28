/* 侧栏入口契约：0.2.0 起统计页从「设置面板」搬到「左侧栏 + main 整页」。
 * 这里只读合成产物 lib/client.js（= build/client.new.js），确保构建产物里真的有这两个座位。
 */
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const client = fs.readFileSync(path.join(root, 'lib', 'client.js'), 'utf8');

let checks = 0;
const check = (name, fn) => {
  fn();
  checks++;
  console.log('  ok  ' + name);
};

check('侧栏入口注册到 sidebar.panellist，id 与 main 的 key 同名', () => {
  assert.match(client, /const PLUGIN_ID = "dsh-usage-stats"/);
  assert.match(client, /ctx\.slots\.inject\("sidebar\.panellist"/);
  assert.match(client, /name: "sidebar\.panellist",\s*\n\s*id: PLUGIN_ID/);
  assert.match(client, /ctx\.slots\.inject\("main"/);
  assert.match(client, /name: "main",\s*\n\s*key: PLUGIN_ID/);
});

check('实际侧栏注册向宿主提供用量洞察名称且保留原固定入口', () => {
  let factory;
  vm.runInNewContext(client, {
    window: { __ModuleLoader__: { load(definition) { factory = definition; } } },
  });
  const slots = [];
  factory.factory((name) => {
    assert.equal(name, 'react');
    return { createElement() {} };
  }).apply({ effect() {}, slots: {
    inject(_name, register) { register(); },
    register(spec) { slots.push(spec); },
  } });
  const sidebar = slots.filter((slot) => slot.name === 'sidebar.panellist');
  const main = slots.filter((slot) => slot.name === 'main');
  assert.equal(sidebar.length, 1);
  assert.equal(main.length, 1);
  assert.equal(sidebar[0].label(), '用量洞察', '侧栏必须显示与插件列表一致的产品名称');
  assert.equal(sidebar[0].id, 'dsh-usage-stats', '不迁移已有固定入口');
  assert.equal(main[0].key, sidebar[0].id, '侧栏仍打开原统计面板');
});

check('统计主标题和无障碍视图名称采用用量洞察，卡册名保留', () => {
  assert.ok(/className: "ust-page-title"[^\n]+\? "模型卡册" : "用量洞察"/.test(client), '统计页主标题应为用量洞察');
  assert.ok(/role: "tablist", "aria-label": "用量洞察视图"/.test(client), '视图无障碍名称应为用量洞察视图');
});

check('包图标采用已选透明蓝渐变三柱（规范化行尾后字节一致）', () => {
  const icon = fs.readFileSync(path.join(root, 'icon.svg'));
  const normalizedIcon = icon.toString('utf8').replace(/\r\n/g, '\n');
  assert.equal(createHash('sha256').update(normalizedIcon, 'utf8').digest('hex'),
    '6d15633b6e92910f868966cd5355db498861bedd6599060820ea2d901ab76d97',
    '包图标必须是用户选定的透明图，不是旧的深色方底图');
});

check('不再占用设置页分区（只有一个入口）', () => {
  assert.doesNotMatch(client, /settings\.section/);
});

check('侧栏图标：更新圆点画在 viewBox 内', () => {
  assert.match(client, /ust-nav-badge/);
  assert.match(client, /cx: 20, cy: 4, r: 3\.2/);
});

check('页脚有版本号，命中更新时给可复制指令', () => {
  assert.match(client, /className: "ust-ver"/);
  assert.match(client, /ust-update-prompt/);
  assert.match(client, /复制更新指令/);
});

check('版本只从宿主端点取，客户端不直连 GitHub', () => {
  assert.match(client, /"\/api\/usage-stats\/version"/);
  assert.doesNotMatch(client, /api\.github\.com/);
});

check('整页容器使用 .ust-page（padding / max-width 由 layout.cjs 统一换算）', () => {
  assert.match(client, /className: "ust-root ust-page"/);
});

check('整页自己撑满高度并滚动（main 座位不给滚动容器）', () => {
  const css = fs.readFileSync(path.join(root, 'build', 'panel.css'), 'utf8');
  const block = /\.ust-page\s*\{([^}]*)\}/.exec(css);
  assert.ok(block, '.ust-page 规则存在');
  assert.match(block[1], /height:\s*100%/, '高度撑满座位');
  assert.match(block[1], /min-height:\s*0/, '允许在 flex 里收缩');
  assert.match(block[1], /overflow-y:\s*auto/, '内容超高时自己滚动');
});

console.log(`OK: ${checks} sidebar checks passed`);
