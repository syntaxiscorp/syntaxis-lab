// Convierte el proyecto iOS generado en "Rito Lentes", la app de prueba de los lentes Meta (movil/lentes/).
// Se instala al lado de Rito, con otro identificador, y no toca la app del capataz. Se corre después de ios.mjs.
// El kit de Meta queda fijo en una versión; docs: https://wearables.developer.meta.com/docs/develop/
import { execFileSync } from 'node:child_process'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const KIT = '1.2.0'
const ESQUEMA = 'ritolentes'
const app = new URL('./ios/App/', import.meta.url)
const plist = fileURLToPath(new URL('App/Info.plist', app))
const poner = (clave, valor) => execFileSync('plutil', ['-replace', clave, '-json', JSON.stringify(valor), plist])
const texto = (clave, valor) => execFileSync('plutil', ['-replace', clave, '-string', valor, plist])

texto('CFBundleDisplayName', 'Rito Lentes')
texto('NSBluetoothAlwaysUsageDescription', 'Rito usa Bluetooth para conectarse con tus lentes Meta.')
texto('NSSpeechRecognitionUsageDescription', 'Rito convierte lo que cuentas en texto para anotar el avance.')
texto('NSLocalNetworkUsageDescription', 'Rito recibe el video de tus lentes Meta por su red Wi-Fi.')
poner('NSBonjourServices', ['_bonjour._tcp'])
poner('UIBackgroundModes', ['processing', 'bluetooth-central', 'bluetooth-peripheral'])
poner('CFBundleURLTypes', [
  { CFBundleTypeRole: 'Editor', CFBundleURLName: '$(PRODUCT_BUNDLE_IDENTIFIER)', CFBundleURLSchemes: [ESQUEMA] },
])
// Sin MetaAppID funciona solo con el modo desarrollador de Meta AI. OptOut apaga la analítica del kit
poner('MWDAT', { AppLinkURLScheme: `${ESQUEMA}://`, MetaAppID: '', Analytics: { OptOut: true } })

// Los permisos de Rito (notificaciones push) más la red Wi-Fi de los lentes
writeFileSync(
  new URL('App/App.entitlements', app),
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>aps-environment</key><string>development</string>
  <key>com.apple.developer.networking.HotspotConfiguration</key><true/>
  <key>com.apple.developer.networking.wifi-info</key><true/>
</dict></plist>
`,
)

const cambiarEn = (archivo, pares) => {
  const url = new URL(archivo, app)
  let t = readFileSync(url, 'utf8')
  for (const [de, a, hecho] of pares) {
    if (hecho && t.includes(hecho)) continue
    if (t.search(de) < 0) throw new Error(`${archivo} no tiene ${de}`)
    t = t.replace(de, a)
  }
  writeFileSync(url, t)
}
cambiarEn('App/CapacitorView.swift', [[/\n {8}CAPBridgeViewController\(\)/, '\n        LentesBridge()', 'LentesBridge()']])
cambiarEn('App/App.swift', [[/CapacitorView\(\)/, 'CapacitorView()\n                .modifier(ConLentes())', 'ConLentes()']])

const id = (n) => `52A7000200000000000000${String(n).padStart(2, '0')}`
const fuentes = ['Lentes.swift', 'LentesMedios.swift', 'LentesAudio.swift', 'LentesVista.swift', 'LentesPlugin.swift']
const modulos = ['MWDATCore', 'MWDATCamera', 'MWDATInputs', 'MWDATMockDevice']
for (const f of fuentes) copyFileSync(new URL(`./lentes/${f}`, import.meta.url), new URL(`App/${f}`, app))
const lineas = (xs, f) => xs.map(f).join('')
cambiarEn('App.xcodeproj/project.pbxproj', [
  [/IPHONEOS_DEPLOYMENT_TARGET = [^;]+;/g, 'IPHONEOS_DEPLOYMENT_TARGET = 17.2;'],
  [/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, 'PRODUCT_BUNDLE_IDENTIFIER = cl.syntaxislab.rito.lentes;'],
  ...(readFileSync(new URL('App.xcodeproj/project.pbxproj', app), 'utf8').includes('MWDATCore')
    ? []
    : [
        [
          /\/\* End PBXBuildFile section \*\//,
          lineas(fuentes, (f, i) => `\t\t${id(10 + i)} = {isa = PBXBuildFile; fileRef = ${id(20 + i)}; };\n`) +
            lineas(modulos, (_, i) => `\t\t${id(30 + i)} = {isa = PBXBuildFile; productRef = ${id(40 + i)}; };\n`) +
            '/* End PBXBuildFile section */',
        ],
        [
          /\/\* End PBXFileReference section \*\//,
          lineas(
            fuentes,
            (f, i) =>
              `\t\t${id(20 + i)} = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = ${f}; sourceTree = "<group>"; };\n`,
          ) + '/* End PBXFileReference section */',
        ],
        [/(\n\s*)(\w{24} \/\* App\.swift \*\/,)/, (_, s, x) => lineas(fuentes, (f, i) => `${s}${id(20 + i)},`) + s + x],
        [
          /(\n\s*)(\w{24} \/\* App\.swift in Sources \*\/,)/,
          (_, s, x) => lineas(fuentes, (f, i) => `${s}${id(10 + i)},`) + s + x,
        ],
        [
          /(\n\s*)(\w{24} \/\* CapApp-SPM in Frameworks \*\/,)/,
          (_, s, x) => s + x + lineas(modulos, (m, i) => `${s}${id(30 + i)},`),
        ],
        [
          /(packageProductDependencies = \()/,
          (_, x) => x + lineas(modulos, (m, i) => `\n\t\t\t\t${id(40 + i)},`),
        ],
        [/(packageReferences = \()/, (_, x) => `${x}\n\t\t\t\t${id(50)},`],
        [
          /\/\* Begin XCSwiftPackageProductDependency section \*\//,
          `/* Begin XCRemoteSwiftPackageReference section */
\t\t${id(50)} = {isa = XCRemoteSwiftPackageReference; repositoryURL = "https://github.com/meta/meta-wearables-dat-ios"; requirement = {kind = exactVersion; version = ${KIT}; }; };
/* End XCRemoteSwiftPackageReference section */

/* Begin XCSwiftPackageProductDependency section */
` +
            lineas(
              modulos,
              (m, i) =>
                `\t\t${id(40 + i)} = {isa = XCSwiftPackageProductDependency; package = ${id(50)}; productName = ${m}; };\n`,
            ),
        ],
      ]),
])
console.log(`Rito Lentes listo, con el kit de Meta ${KIT}`)
