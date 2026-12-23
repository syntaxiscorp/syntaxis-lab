// Ajusta el proyecto iOS generado (solo en macOS, usa plutil):
// - textos con que iOS pide micrófono, dictado, cámara y fotos: sin ellos la app se cierra al usarlos;
// - solo iPhone, vertical y en español, como la usa el capataz en obra;
// - manifiesto de privacidad que Apple exige por el plugin de archivos;
// - el teclado achica la vista en vez de taparla (el plugin de teclado solo quita la barra que flota encima);
// - notificaciones push: permiso de la app (entitlement) y entrega del identificador del teléfono al plugin;
// - versión: la de frontend/package.json y el número de compilación (RITO_BUILD), igual que en la APK;
// - equipo de Apple con que se firma (APPLE_TEAM_ID, opcional: en el simulador no hace falta).
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const app = new URL('./ios/App/', import.meta.url)
const plist = fileURLToPath(new URL('App/Info.plist', app))
const poner = (clave, valor) => execFileSync('plutil', ['-replace', clave, '-json', JSON.stringify(valor), plist])
const texto = (clave, valor) => execFileSync('plutil', ['-replace', clave, '-string', valor, plist])

texto('NSMicrophoneUsageDescription', 'Rito usa el micrófono para escuchar tus notas de voz.')
texto('NSSpeechRecognitionUsageDescription', 'Rito convierte tus notas de voz en texto para anotar el avance.')
texto('NSCameraUsageDescription', 'Rito usa la cámara para que mandes fotos y videos del avance.')
texto('NSPhotoLibraryUsageDescription', 'Rito usa tus fotos para que adjuntes evidencia del avance.')
texto('CFBundleDevelopmentRegion', 'es')
poner('CFBundleLocalizations', ['es'])
poner('UIRequiredDeviceCapabilities', ['arm64'])
poner('UISupportedInterfaceOrientations', ['UIInterfaceOrientationPortrait'])
// La app solo usa HTTPS: así App Store Connect no pregunta por cifrado en cada versión
execFileSync('plutil', ['-replace', 'ITSAppUsesNonExemptEncryption', '-bool', 'NO', plist])

writeFileSync(
  new URL('App/PrivacyInfo.xcprivacy', app),
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>NSPrivacyTracking</key><false/>
  <key>NSPrivacyAccessedAPITypes</key>
  <array>
    <dict>
      <key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategoryFileTimestamp</string>
      <key>NSPrivacyAccessedAPITypeReasons</key><array><string>C617.1</string></array>
    </dict>
  </array>
</dict>
</plist>
`,
)

// La plantilla ignora toda el área segura, también la del teclado, y el chat queda debajo. Con .container la app llega
// a los bordes de la pantalla, pero SwiftUI la achica al abrir el teclado
const vista = new URL('App/App.swift', app)
const swift = readFileSync(vista, 'utf8')
const conTeclado = swift.replace(/\.ignoresSafeArea\((\.container)?\)/, '.ignoresSafeArea(.container)')
if (!conTeclado.includes('.ignoresSafeArea(.container)')) throw new Error('App.swift ya no usa ignoresSafeArea')
writeFileSync(vista, conTeclado)

const delegado = new URL('App/AppDelegate.swift', app)
const antes = readFileSync(delegado, 'utf8')
if (!antes.includes('capacitorDidRegisterForRemoteNotifications')) {
  const fin = antes.lastIndexOf('}')
  writeFileSync(
    delegado,
    `${antes.slice(0, fin)}
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
}
`,
  )
}
// Xcode cambia "development" por "production" solo, al exportar para TestFlight o App Store
writeFileSync(
  new URL('App/App.entitlements', app),
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>aps-environment</key><string>development</string></dict></plist>
`,
)

const { version } = JSON.parse(readFileSync(new URL('../frontend/package.json', import.meta.url), 'utf8'))
const build = Number.parseInt(process.env.RITO_BUILD, 10) || 1
const equipo = process.env.APPLE_TEAM_ID || ''
if (equipo && !/^[A-Z0-9]{10}$/.test(equipo)) throw new Error('APPLE_TEAM_ID debe tener 10 letras o números')

const proyecto = new URL('App.xcodeproj/project.pbxproj', app)
let p = readFileSync(proyecto, 'utf8')
// Si una versión nueva de Capacitor cambia la plantilla, falla acá y no en la revisión de Apple
const cambiar = (de, a) => {
  if (p.search(de) < 0) throw new Error(`El proyecto iOS no tiene ${de}`)
  p = p.replace(de, a)
}
cambiar(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`)
cambiar(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`)
cambiar(/TARGETED_DEVICE_FAMILY = [^;]+;/g, 'TARGETED_DEVICE_FAMILY = 1;')
if (!p.includes('CODE_SIGN_ENTITLEMENTS'))
  cambiar(
    /CODE_SIGN_STYLE = Automatic;/g,
    'CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n\t\t\t\tCODE_SIGN_STYLE = Automatic;',
  )
if (equipo) {
  p = p.replace(/\s*DEVELOPMENT_TEAM = [^;]*;/g, '')
  cambiar(/CODE_SIGN_STYLE = Automatic;/g, `CODE_SIGN_STYLE = Automatic;\n\t\t\t\tDEVELOPMENT_TEAM = ${equipo};`)
}
if (!p.includes('PrivacyInfo.xcprivacy')) {
  const REF = '52A70001000000000000A001',
    USO = '52A70001000000000000A002',
    nombre = '/* PrivacyInfo.xcprivacy */'
  cambiar(
    /\/\* End PBXBuildFile section \*\//,
    `\t\t${USO} ${nombre} = {isa = PBXBuildFile; fileRef = ${REF} ${nombre}; };\n/* End PBXBuildFile section */`,
  )
  cambiar(
    /\/\* End PBXFileReference section \*\//,
    `\t\t${REF} ${nombre} = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; };\n/* End PBXFileReference section */`,
  )
  cambiar(/(\n\s*)(\w{24} \/\* LaunchScreen\.storyboard \*\/,)/, `$1${REF} ${nombre},$1$2`)
  cambiar(/(\n\s*)(\w{24} \/\* LaunchScreen\.storyboard in Resources \*\/,)/, `$1${USO} ${nombre},$1$2`)
}
writeFileSync(proyecto, p)
console.log(`iOS versión ${version} (compilación ${build})${equipo ? '' : ', sin equipo de firma'}`)
