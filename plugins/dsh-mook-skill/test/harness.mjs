/**
 * dsh-mook-skill 自测：不需要真实宿主，用假的 ctx 驱动插件真身。
 *
 *   node test/harness.mjs
 *
 * 覆盖三件事：
 *   1. 14 个工具定义形状合法、名字唯一且都带 mook_ 前缀；
 *   2. 按逐工具开关注册/注销（read 开、write/exec/danger 默认关）；
 *   3. 技能能从 SKILL.md 解析出来并注册。
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

// DSH_HOME 必须在 import 之前设置：插件在读配置时才取它。
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'mook-test-'))
process.env.DSH_HOME = tmpHome
// 自测不发真实网络请求：关闭自动发现。
process.env.MOOK_DISCOVERY = 'off'

const mod = await import(path.join(root, 'lib/index.js'))
const { buildTools } = await import(path.join(root, 'lib/tools.js'))
const { internals } = mod

let pass = 0
const failures = []
const pending = []
function check(label, fn) {
  try {
    const result = fn()
    if (result !== null && typeof result === 'object' && typeof result.then === 'function') {
      pending.push(
        result.then(
          () => {
            pass += 1
          },
          (error) => {
            failures.push(`${label}: ${error?.message ?? error}`)
          },
        ),
      )
      return
    }
    pass += 1
  } catch (error) {
    failures.push(`${label}: ${error?.message ?? error}`)
  }
}

// ── 假连接：不发真实请求 ────────────────────────────────────────────────────
const fakeConnection = async () => ({ config: { baseUrl: 'http://127.0.0.1:5866' }, key: 'mk_' + '0'.repeat(48) })
const allTools = buildTools(fakeConnection)

// ── 1. 工具定义 ─────────────────────────────────────────────────────────────
check('工具数量为 14', () => assert.equal(allTools.length, 14))

check('工具名唯一', () => {
  const names = allTools.map((entry) => entry.definition.name)
  assert.equal(new Set(names).size, names.length)
})

check('所有工具名带 mook_ 前缀', () => {
  for (const entry of allTools) assert.match(entry.definition.name, /^mook_[a-z_]+$/)
})

check('每个工具的分组合法', () => {
  for (const entry of allTools) assert.ok(['read', 'write', 'exec', 'danger'].includes(entry.group), entry.group)
})

check('工具定义结构完整', () => {
  for (const entry of allTools) {
    const d = entry.definition
    assert.equal(typeof d.name, 'string')
    assert.ok(d.description.length > 10, `${d.name} 缺描述`)
    assert.equal(d.parameters.type, 'object')
    assert.ok(Array.isArray(d.parameters.required))
    // required 必须是 properties 的子集，否则宿主会拒
    for (const key of d.parameters.required) assert.ok(Object.hasOwn(d.parameters.properties, key), `${d.name}: ${key}`)
    assert.equal(typeof d.execute, 'function')
    assert.equal(typeof d.output.render, 'function')
    assert.equal(d.output.schema.type, 'object')
  }
})

check('删除类工具要求 confirm', () => {
  for (const name of ['mook_remove_server', 'mook_delete_command']) {
    const entry = allTools.find((item) => item.definition.name === name)
    assert.ok(entry, `${name} 不存在`)
    assert.ok(entry.definition.parameters.required.includes('confirm'), `${name} 没要求 confirm`)
  }
})

check('confirm 不为 true 时拒绝执行', async () => {
  const entry = allTools.find((item) => item.definition.name === 'mook_delete_command')
  await assert.rejects(() => entry.definition.execute({ command_id: 'x' }, {}), /confirm=true/)
})

// ── 2. 工具开关与注册 ───────────────────────────────────────────────────────
const registered = []
const toolsService = {
  register(definition) {
    registered.push(definition.name)
    return () => {
      const at = registered.indexOf(definition.name)
      if (at >= 0) registered.splice(at, 1)
    }
  },
}
const skillsService = {
  register(skill) {
    // 模拟 DSH dsh-skill 的 validateDefinition：source / provider 必须是字符串，
    // 缺了它们真实宿主会在 skill("mook") 时报错。
    assert.equal(typeof skill.name, 'string')
    assert.match(skill.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    assert.equal(typeof skill.description, 'string')
    assert.ok(skill.description.length > 0)
    assert.equal(typeof skill.source, 'string')
    assert.equal(typeof skill.provider, 'string')
    assert.equal(typeof skill.content, 'string')
    registered.push('skill:' + skill.name)
    return () => {}
  },
}
const webServerService = { register: () => () => {} }

const fakeCtx = {
  logger: { info() {}, warn() {} },
  tools: toolsService,
  skills: skillsService,
  webServer: webServerService,
  effect(fn) {
    const dispose = fn()
    return dispose
  },
  get(service) {
    if (service === 'tools') return toolsService
    if (service === 'skills') return skillsService
    if (service === 'webServer') return webServerService
    if (service === 'webRuntime') return undefined
    if (service === 'credentials') return undefined
    return undefined
  },
  inject(_services, fn) {
    fn(this)
  },
}

mod.apply(fakeCtx)

check('默认只注册 read 组（4 个）', () => {
  const toolNames = registered.filter((n) => !n.startsWith('skill:'))
  assert.deepEqual(toolNames.sort(), [
    'mook_get_server',
    'mook_list_commands',
    'mook_list_servers',
  ].sort())
})

check('技能已注册', () => assert.ok(registered.includes('skill:mook')))

check('技能内容解析正确', () => {
  const skill = internals.loadSkillSync()
  assert.equal(skill.name, 'mook')
  assert.ok(skill.description.length > 20)
  assert.ok(skill.whenToUse && skill.whenToUse.includes('Mook'))
  assert.ok(skill.content.trimStart().startsWith('# Mook'), '正文应以标题开头（frontmatter 已剥离）')
  assert.ok(!skill.content.includes('name: mook'), 'frontmatter 没被剥干净')
  assert.ok(fs.existsSync(skill.path))
})

check('技能定义满足 DSH 校验（含 source / provider）', () => {
  const skill = internals.loadSkillSync()
  assert.equal(skill.source, 'runtime')
  assert.equal(skill.provider, 'dsh-mook')
  assert.equal(typeof skill.content, 'string')
  assert.ok(skill.whenToUse === undefined || typeof skill.whenToUse === 'string')
})

// ── 3. 配置读写与开关 ───────────────────────────────────────────────────────
check('配置文件可写可读', () => {
  const config = internals.readConfig()
  assert.equal(config.baseUrl, '')
  assert.equal(config.mode, 'read')
  assert.deepEqual(config.tools, {})
})

check('默认值符合只读模式', () => {
  const config = internals.readConfig()
  assert.equal(internals.isToolEnabled(config, 'mook_list_servers', 'read'), true)
  assert.equal(internals.isToolEnabled(config, 'mook_exec_command', 'exec'), false)
  assert.equal(internals.isToolEnabled(config, 'mook_delete_command', 'danger'), false)
  assert.equal(internals.isToolEnabled(config, 'mook_save_command', 'write'), false)
})

check('权限模式决定默认工具组', () => {
  const operate = { mode: 'operate', tools: {} }
  assert.equal(internals.isToolEnabled(operate, 'mook_exec_command', 'exec'), true)
  assert.equal(internals.isToolEnabled(operate, 'mook_save_command', 'write'), true)
  assert.equal(internals.isToolEnabled(operate, 'mook_delete_command', 'danger'), false)
  const full = { mode: 'full', tools: {} }
  assert.equal(internals.isToolEnabled(full, 'mook_delete_command', 'danger'), true)
})

check('模式是工具上限：只读模式不能被逐工具 / 组开关绕过', () => {
  const config = { mode: 'read', tools: { mook_exec_command: true, exec: true, mook_save_command: true, write: true } }
  assert.equal(internals.isToolEnabled(config, 'mook_exec_command', 'exec'), false)
  assert.equal(internals.isToolEnabled(config, 'mook_write_file', 'exec'), false)
  assert.equal(internals.isToolEnabled(config, 'mook_save_command', 'write'), false)
  assert.equal(internals.isToolEnabled(config, 'mook_list_servers', 'read'), true)
})

check('模式允许的分组内仍可用开关关闭工具', () => {
  const config = { mode: 'operate', tools: { mook_exec_command: false, exec: false } }
  assert.equal(internals.isToolEnabled(config, 'mook_exec_command', 'exec'), false)
  assert.equal(internals.isToolEnabled(config, 'mook_write_file', 'exec'), false)
  assert.equal(internals.isToolEnabled(config, 'mook_save_command', 'write'), true)
  assert.equal(internals.isToolEnabled(config, 'mook_delete_command', 'danger'), false)
})

check('旧版配置无 mode 时按旧开关推导模式，显式 mode 优先', () => {
  assert.equal(internals.normalizeConfig({ tools: {} }).mode, 'read')
  assert.equal(internals.normalizeConfig({ tools: { mook_save_command: true } }).mode, 'operate')
  assert.equal(internals.normalizeConfig({ tools: { mook_remove_server: true } }).mode, 'full')
  const legacy = internals.normalizeConfig({ mode: 'read', tools: { mook_exec_command: true, mook_remove_server: true } })
  assert.equal(legacy.mode, 'read')
  assert.equal(internals.isToolEnabled(legacy, 'mook_exec_command', 'exec'), false)
  assert.equal(internals.isToolEnabled(legacy, 'mook_remove_server', 'danger'), false)
})

check('三档权限模式的 scope 映射', () => {
  assert.deepEqual(internals.scopesForMode('read'), ['servers:read', 'commands:read'])
  assert.ok(internals.scopesForMode('operate').includes('servers:exec'))
  assert.ok(internals.scopesForMode('full').includes('servers:write'))
})

check('modeNeedsRepair 判断密钥权限是否足够', () => {
  const readKey = { grantedScopes: ['servers:read', 'commands:read'] }
  assert.equal(internals.modeNeedsRepair(readKey, 'read'), false)
  assert.equal(internals.modeNeedsRepair(readKey, 'operate'), true)
  const fullKey = { grantedScopes: ['servers:read', 'servers:write', 'servers:exec', 'commands:read', 'commands:write'] }
  assert.equal(internals.modeNeedsRepair(fullKey, 'operate'), false)
  assert.equal(internals.modeNeedsRepair({ grantedScopes: [] }, 'operate'), false)
})

check('坏地址回退自动检测', () => {
  const config = internals.normalizeConfig({ baseUrl: 'not a url' })
  assert.equal(config.baseUrl, '')
})

check('默认地址视为自动检测', () => {
  const config = internals.normalizeConfig({ baseUrl: 'http://127.0.0.1:5866' })
  assert.equal(config.baseUrl, '')
  const manual = internals.normalizeConfig({ baseUrl: 'http://10.0.0.2:5866/' })
  assert.equal(manual.baseUrl, 'http://10.0.0.2:5866')
})

check('尾斜杠被去掉', () => {
  assert.equal(internals.normalizeBaseUrlInput('http://1.2.3.4:5866/'), 'http://1.2.3.4:5866')
})

// ── 4. 设置页状态载荷 ───────────────────────────────────────────────────────
check('状态载荷含工具清单与新字段', async () => {
  const payload = await internals.buildStatePayload(fakeCtx, allTools)
  assert.equal(payload.toolCount, 14)
  assert.equal(payload.tools.length, 14)
  assert.ok(payload.tools.every((t) => typeof t.enabled === 'boolean'))
  assert.deepEqual(payload.toolGroups, ['read', 'write', 'exec', 'danger'])
  assert.ok(!('mcpScript' in payload), '仍残留 MCP 字段')
  assert.equal(payload.mode, 'read')
  assert.deepEqual(payload.allowedGroups, { read: true, write: false, exec: false, danger: false })
  assert.equal(payload.modes.length, 3)
  assert.ok(payload.discovery && typeof payload.discovery.checked === 'boolean')
  assert.equal(payload.pairing.status, 'idle')
})

check('手动密钥可从 /api/agent/me 同步权限与有效期', async () => {
  const prevKey = process.env.MOOK_API_KEY
  const prevFetch = globalThis.fetch
  process.env.MOOK_API_KEY = 'mk_' + 'a'.repeat(48)
  let called = ''
  globalThis.fetch = async (url) => {
    called = String(url)
    return new Response(
      JSON.stringify({
        id: 1,
        name: 'Manual Key',
        prefix: 'mk_aaaaaaaaa',
        scopes: ['servers:read', 'commands:read'],
        expires_at: '2027-01-01T00:00:00Z',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }
  try {
    const config = internals.normalizeConfig({ baseUrl: 'http://10.0.0.2:5866' })
    await internals.refreshKeyInfo(fakeCtx, config)
    assert.equal(called, 'http://10.0.0.2:5866/api/agent/me')
    assert.deepEqual(config.grantedScopes, ['servers:read', 'commands:read'])
    assert.equal(config.keyName, 'Manual Key')
    assert.equal(config.keyExpiresAt, '2027-01-01T00:00:00Z')
    assert.equal(internals.modeNeedsRepair(config, 'read'), false)
    assert.equal(internals.modeNeedsRepair(config, 'operate'), true)
  } finally {
    globalThis.fetch = prevFetch
    if (prevKey === undefined) delete process.env.MOOK_API_KEY
    else process.env.MOOK_API_KEY = prevKey
  }
})

// ── 5. 客户端注册 ───────────────────────────────────────────────────────────
check('客户端通过官方槽位注册设置页与导航图标', () => {
  const source = fs.readFileSync(path.join(root, 'lib/client.js'), 'utf8')
  let exported
  const fakeReact = { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
  const fakeRequire = (id) => {
    if (id === 'react') return fakeReact
    throw new Error('unexpected require: ' + id)
  }
  const fakeWindow = { __ModuleLoader__: { load(def) { exported = def.factory(fakeRequire) } } }
  const fakeDoc = {
    head: { appendChild() {} },
    querySelector: () => null,
    createElement: () => ({ setAttribute() {}, textContent: '' }),
    body: null,
  }
  new Function('window', 'document', source)(fakeWindow, fakeDoc)
  assert.ok(exported && exported.inject.includes('slots'))
  const registrations = []
  const slots = {
    inject(_name, fn) { fn() },
    register(options, component) { registrations.push({ options, component }); return () => {} },
  }
  exported.apply({ slots, effect: (fn) => fn() })
  const section = registrations.find((r) => r.options.name === 'settings.section' && r.options.id === 'mook')
  const icon = registrations.find((r) => r.options.name === 'settings.section.icon' && r.options.id === 'mook')
  assert.ok(section, '缺少 settings.section 注册')
  assert.ok(icon, '缺少 settings.section.icon 注册')
  const node = icon.component({ size: 18, active: true })
  assert.equal(node.type, 'svg')
  assert.equal(node.props.width, 18)
  assert.equal(node.props.viewBox, '0 0 24 24')
  assert.equal(node.children.length, 3)
})

// ── 结果 ────────────────────────────────────────────────────────────────────
await Promise.all(pending)
fs.rmSync(tmpHome, { recursive: true, force: true })

if (failures.length > 0) {
  console.error(`\n✗ ${failures.length} 项失败，${pass} 项通过\n`)
  for (const failure of failures) console.error('  - ' + failure)
  process.exit(1)
}
console.log(`✓ 全部 ${pass} 项通过`)
