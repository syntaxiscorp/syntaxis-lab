// Pruebas de las funciones de Vercel contra una API de Anthropic simulada en local.
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'

const KEY = 'sk-ant-prueba-que-no-debe-volver'
let servidor
let pedidos = []
let rechazarFallback = false

const sse = (texto) =>
  [
    [
      'message_start',
      {
        type: 'message_start',
        message: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 12, output_tokens: 1 },
        },
      },
    ],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ...texto
      .split(' ')
      .map((p, i) => [
        'content_block_delta',
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: (i ? ' ' : '') + p } },
      ]),
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    [
      'message_delta',
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 7 } },
    ],
    ['message_stop', { type: 'message_stop' }],
  ]
    .map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`)
    .join('')

before(async () => {
  servidor = createServer((req, res) => {
    let b = ''
    req.on('data', (c) => (b += c))
    req.on('end', () => {
      const cuerpo = JSON.parse(b || '{}')
      pedidos.push({ url: req.url, headers: req.headers, cuerpo })
      if (rechazarFallback && cuerpo.fallbacks) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        return res.end(
          JSON.stringify({
            type: 'error',
            error: { type: 'invalid_request_error', message: 'fallbacks: not supported' },
          }),
        )
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.end(sse('Hola desde la obra'))
    })
  })
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${servidor.address().port}`
})
after(() => servidor.close())
beforeEach(() => {
  pedidos = []
  rechazarFallback = false
  process.env.ANTHROPIC_API_KEY = KEY
})

const { GET, POST: guardar } = await import('../api/settings.js')
const { POST: llm, OPTIONS } = await import('../api/llm.js')

const pedir = (url, body, headers = {}) =>
  new Request(`https://rito.example${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })

async function eventos(res) {
  const txt = await res.text()
  return txt
    .split('\n\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l.replace(/^data: /, '')))
}

test('settings nunca devuelve la clave y avisa que no guarda estado', async () => {
  const r = await GET(new Request('https://rito.example/api/settings'))
  const txt = await r.text()
  assert.ok(!txt.includes(KEY))
  const j = JSON.parse(txt)
  assert.equal(j.has_key, true)
  assert.equal(j.key_source, 'entorno')
  assert.equal(j.sin_estado, true)
})

test('settings no acepta una clave desde el panel', async () => {
  const r = await guardar(pedir('/api/settings', { api_key: 'sk-ant-otra' }))
  assert.equal(r.status, 400)
})

test('settings valida el esfuerzo y devuelve el modelo pedido', async () => {
  assert.equal((await guardar(pedir('/api/settings', { effort: 'turbo' }))).status, 400)
  const j = await (await guardar(pedir('/api/settings', { model: 'claude-sonnet-5-5', effort: 'high' }))).json()
  assert.equal(j.model, 'claude-sonnet-5-5')
  assert.equal(j.effort, 'high')
})

test('llm sin clave responde 400', async () => {
  delete process.env.ANTHROPIC_API_KEY
  const r = await llm(pedir('/api/llm', { system: 's', user: 'u' }))
  assert.equal(r.status, 400)
})

test('llm transmite el texto y termina con done y metadatos', async () => {
  const r = await llm(
    pedir('/api/llm', { system: 'Eres Rito', user: 'Hola', images: ['AAAA'], model: 'claude-opus-5-5', effort: 'low' }),
  )
  assert.equal(r.headers.get('content-type'), 'text/event-stream')
  const ev = await eventos(r)
  const fin = ev.at(-1)
  assert.equal(fin.type, 'done')
  assert.equal(fin.text, 'Hola desde la obra')
  assert.equal(fin.meta.esfuerzo, 'low')
  assert.equal(fin.meta.tokens_salida, 7)
  const { cuerpo, headers } = pedidos[0]
  assert.equal(cuerpo.model, 'claude-opus-5-5')
  assert.deepEqual(cuerpo.thinking, { type: 'adaptive' })
  assert.equal(cuerpo.output_config.effort, 'low')
  assert.equal(cuerpo.messages.at(-1).content[0].type, 'image')
  assert.equal(cuerpo.fallbacks, 'default')
  assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/)
})

test('llm manda los PDF como documentos antes de las fotos y el texto', async () => {
  const docs = [
    { nombre: 'protocolo.pdf', data: 'JVBERi0x' },
    { nombre: 'b.pdf', data: 'JVBERi0y' },
    { nombre: 'c.pdf', data: 'JVBERi0z' },
  ]
  const ev = await eventos(
    await llm(pedir('/api/llm', { system: 's', user: 'Revisa', images: ['AAAA'], documents: docs })),
  )
  assert.equal(ev.at(-1).type, 'done')
  const c = pedidos[0].cuerpo.messages.at(-1).content
  assert.deepEqual(
    c.map((b) => b.type),
    ['document', 'document', 'image', 'text'],
  )
  assert.deepEqual(c[0].source, { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0x' })
  assert.equal(c[0].title, 'protocolo.pdf')
})

test('llm reintenta sin fallback si la cuenta no lo acepta', async () => {
  rechazarFallback = true
  const ev = await eventos(await llm(pedir('/api/llm', { system: 's', user: 'u' })))
  assert.equal(ev.at(-1).type, 'done')
  assert.equal(pedidos.length, 2)
  assert.equal(pedidos[1].cuerpo.fallbacks, undefined)
})

test('modelo desconocido cae al modelo por defecto', async () => {
  await eventos(await llm(pedir('/api/llm', { system: 's', user: 'u', model: 'gpt-x' })))
  assert.equal(pedidos[0].cuerpo.model, 'claude-opus-5-5')
})

test('CORS solo para la app Android y orígenes configurados', async () => {
  const ok = OPTIONS(
    new Request('https://rito.example/api/llm', { method: 'OPTIONS', headers: { Origin: 'https://localhost' } }),
  )
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://localhost')
  const no = OPTIONS(
    new Request('https://rito.example/api/llm', { method: 'OPTIONS', headers: { Origin: 'https://otro.example' } }),
  )
  assert.equal(no.headers.get('access-control-allow-origin'), null)
})

test('settings entrega en vivo solo una URL de Firebase Realtime Database', async () => {
  const { vivo } = await import('../api/_comun.js')
  process.env.FIREBASE_DATABASE_URL = 'https://rito-demo-default-rtdb.firebaseio.com/'
  assert.deepEqual(vivo(), { databaseURL: 'https://rito-demo-default-rtdb.firebaseio.com' })
  const r = await GET(new Request('https://rito.example/api/settings'))
  assert.equal((await r.json()).vivo.databaseURL, 'https://rito-demo-default-rtdb.firebaseio.com')
  process.env.FIREBASE_DATABASE_URL = 'https://rito-demo-default-rtdb.us-central1.firebasedatabase.app'
  assert.equal(vivo().databaseURL, 'https://rito-demo-default-rtdb.us-central1.firebasedatabase.app')
  process.env.FIREBASE_DATABASE_URL = 'https://otro.example.com'
  assert.equal(vivo(), null)
  process.env.FIREBASE_DATABASE_URL = 'http://rito-demo.firebaseio.com'
  assert.equal(vivo(), null)
  delete process.env.FIREBASE_DATABASE_URL
  assert.equal(vivo(), null)
})

test('voz: sin GOOGLE_TTS_KEY responde 501 y settings avisa que no hay voz', async () => {
  delete process.env.GOOGLE_TTS_KEY
  const { POST: voz } = await import('../api/voz.js')
  const r = await voz(new Request('https://rito.example/api/voz', { method: 'POST', body: JSON.stringify({ texto: 'hola' }) }))
  assert.equal(r.status, 501)
  assert.equal((await (await GET(new Request('https://rito.example/api/settings'))).json()).voz, false)
})

test('voz: manda el texto acotado a Google y devuelve MP3 sin exponer la clave', async () => {
  process.env.GOOGLE_TTS_KEY = 'clave-tts-prueba'
  const { POST: voz } = await import('../api/voz.js')
  const antes = globalThis.fetch
  let pedido
  globalThis.fetch = async (url, opts) => {
    pedido = { url, body: JSON.parse(opts.body) }
    return new Response(JSON.stringify({ audioContent: Buffer.from('mp3').toString('base64') }))
  }
  try {
    const r = await voz(
      new Request('https://rito.example/api/voz', { method: 'POST', body: JSON.stringify({ texto: 'a'.repeat(5000) }) }),
    )
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('content-type'), 'audio/mpeg')
    assert.equal(Buffer.from(await r.arrayBuffer()).toString(), 'mp3')
    assert.equal(pedido.body.input.text.length, 900)
    assert.equal(pedido.body.voice.languageCode, 'es-US')
    assert.ok(pedido.url.startsWith('https://texttospeech.googleapis.com/'))
    assert.equal((await (await GET(new Request('https://rito.example/api/settings'))).json()).voz, true)
  } finally {
    globalThis.fetch = antes
    delete process.env.GOOGLE_TTS_KEY
  }
})

test('push: registra teléfonos y avisa con textos fijos, sin exponer la clave ni los teléfonos', async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const p8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64')
  const { POST: push } = await import('../api/push.js')
  const kv = new Map()
  const env = {
    PUSH: {
      put: async (k, v, o) => void kv.set(k, o?.metadata),
      delete: async (k) => void kv.delete(k),
      list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: kv.get(name) })) }),
    },
  }
  const pedir = (b) => push(new Request('https://rito.example/api/push', { method: 'POST', body: JSON.stringify(b) }), env)
  const bueno = 'a'.repeat(64),
    viejo = 'b'.repeat(64)
  assert.equal((await pedir({ token: bueno, sala: 'obra' })).status, 501)
  Object.assign(process.env, {
    APNS_KEY: `-----BEGIN PRIVATE KEY-----\n${p8}\n-----END PRIVATE KEY-----`,
    APNS_KEY_ID: 'CLAVE12345',
    APNS_TEAM_ID: 'EQUIPO1234',
  })
  const antes = globalThis.fetch
  const envios = []
  globalThis.fetch = async (url, opts) => {
    envios.push({ url, opts })
    if (url.includes(viejo)) return new Response('{"reason":"Unregistered"}', { status: 410 })
    // Teléfono con la app instalada desde Xcode: solo lo conoce el servicio de pruebas
    if (!url.includes('sandbox')) return new Response('{"reason":"BadDeviceToken"}', { status: 400 })
    return new Response('')
  }
  try {
    assert.equal((await pedir({ token: '../otra', sala: 'obra' })).status, 400)
    assert.equal((await pedir({ token: bueno, sala: 'obra' })).status, 200)
    assert.equal((await pedir({ token: viejo, sala: 'obra' })).status, 200)
    assert.equal((await pedir({ aviso: 'toString', sala: 'obra' })).status, 400)
    assert.deepEqual(await (await pedir({ aviso: 'pedido', sala: 'otra' })).json(), { enviados: 0, fallidos: 0 })
    assert.equal(envios.length, 0)
    const r = await pedir({ aviso: 'pedido', chat: 'c1-dia', sala: 'obra', texto: 'texto ajeno' })
    const cuerpo = await r.text()
    assert.deepEqual(JSON.parse(cuerpo), { enviados: 1, fallidos: 1 })
    assert.ok(!cuerpo.includes(bueno) && !cuerpo.includes(p8))
    assert.ok(envios.every((e) => !e.opts.body.includes('texto ajeno')))
    assert.match(envios[0].opts.headers.authorization, /^bearer [\w-]+\.[\w-]+\.[\w-]{86}$/)
    assert.deepEqual([...kv.keys()], [`tel:obra:${bueno}`])
    // Cada app tiene su identificador ante Apple; un teléfono registrado antes, sin app, es Rito
    const lentes = 'c'.repeat(64)
    assert.equal((await pedir({ token: lentes, app: 'toString', sala: 'dos' })).status, 400)
    assert.equal((await pedir({ token: lentes, app: 'lentes', sala: 'dos' })).status, 200)
    kv.set(`tel:dos:${bueno}`, undefined)
    envios.length = 0
    await pedir({ aviso: 'mensaje', sala: 'dos' })
    const temas = Object.fromEntries(envios.map((e) => [e.url.split('/').at(-1)[0], e.opts.headers['apns-topic']]))
    assert.deepEqual(temas, { a: 'cl.syntaxislab.rito', c: 'cl.syntaxislab.rito.lentes' })
    // Número del icono: acompaña al aviso o va solo, sin texto ni sonido
    const aps = async (b) => (await pedir({ sala: 'obra', ...b }), JSON.parse(envios.at(-1).opts.body).aps)
    assert.equal((await aps({ aviso: 'pedido', n: 3 })).badge, 3)
    assert.deepEqual(await aps({ aviso: 'numero', n: 0 }), { badge: 0 })
    assert.ok(!('badge' in (await aps({ aviso: 'mensaje', n: '7' }))))
    for (const n of [undefined, -1, 1.5, 1000, 'x']) assert.equal((await pedir({ aviso: 'numero', n, sala: 'obra' })).status, 400)
  } finally {
    globalThis.fetch = antes
    for (const k of ['APNS_KEY', 'APNS_KEY_ID', 'APNS_TEAM_ID']) delete process.env[k]
  }
})
