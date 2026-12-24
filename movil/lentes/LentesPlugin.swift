import Capacitor
import SwiftUI
import UIKit

extension Notification.Name {
    static let abrirLentes = Notification.Name("ritoAbrirLentes")
    static let contarLentes = Notification.Name("ritoContarLentes")
}

// Lo que pasa de los lentes al chat. No se da por entregado, ni se borra del teléfono, hasta que la web lo confirma
@MainActor
enum Entregas {
    fileprivate(set) static var recibidas = Set<String>()
    static var web: ((String, [String: Any]) -> Void)?

    static func mandar(_ cs: [Captura], voz: Voz? = nil) async -> Bool {
        let id = UUID().uuidString
        var datos: [String: Any] = ["id": id, "archivos": cs.map {
            ["ruta": $0.url.absoluteString, "nombre": $0.url.lastPathComponent, "tipo": $0.tipo]
        }]
        // Con voz es un reporte completo: el chat lo manda al tiro
        if let v = voz { datos["voz"] = ["texto": v.texto, "segundos": v.segundos, "ruta": v.url.absoluteString] }
        web?("capturas", datos)
        // Con la app en segundo plano la web no corre: ese tiempo no cuenta
        var espera = 0
        while !recibidas.contains(id), espera < 100 {
            try? await Task.sleep(for: .milliseconds(100))
            if UIApplication.shared.applicationState == .active { espera += 1 }
        }
        guard recibidas.contains(id) else { return false }
        for u in cs.map(\.url) + [voz?.url].compactMap({ $0 }) { try? FileManager.default.removeItem(at: u) }
        return true
    }
}

// La web muestra el botón "Lentes" solo si este plugin existe, o sea, solo en la app de prueba
@objc(LentesPlugin)
final class LentesPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LentesPlugin"
    let jsName = "Lentes"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "abrir", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recibido", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "actualizar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "contar", returnType: CAPPluginReturnPromise),
    ]

    @objc func abrir(_ call: CAPPluginCall) {
        var datos = DatosLentes()
        if let base = call.getString("base").flatMap({ URL(string: $0) }), base.host != nil { datos.base = base }
        datos.sala = call.getString("sala") ?? datos.sala
        datos.capataz = call.getString("capataz") ?? ""
        datos.nombre = call.getString("nombre") ?? ""
        datos.tareas = call.getString("tareas") ?? ""
        DispatchQueue.main.async {
            Lentes.datos = datos
            NotificationCenter.default.post(name: .abrirLentes, object: nil)
        }
        call.resolve()
    }

    // El panel queda abierto junto al chat: las tareas pueden cambiar entremedio
    @objc func actualizar(_ call: CAPPluginCall) {
        let tareas = call.getString("tareas") ?? ""
        DispatchQueue.main.async { Lentes.datos.tareas = tareas }
        call.resolve()
    }

    // El micrófono del chat, con la cámara encendida, usa el de los lentes
    @objc func contar(_ call: CAPPluginCall) {
        DispatchQueue.main.async { NotificationCenter.default.post(name: .contarLentes, object: nil) }
        call.resolve()
    }

    @objc func recibido(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        DispatchQueue.main.async { Entregas.recibidas.insert(id) }
        call.resolve()
    }

    // retainUntilConsumed: si la web se está recargando, le llega apenas vuelve
    override func load() {
        DispatchQueue.main.async {
            Entregas.web = { [weak self] evento, datos in self?.notifyListeners(evento, data: datos, retainUntilConsumed: evento == "capturas") }
        }
    }
}

final class LentesBridge: CAPBridgeViewController {
    override func capacitorDidLoad() { bridge?.registerPluginInstance(LentesPlugin()) }
}

// Envuelve la pantalla de Rito: pone el panel de los lentes arriba del chat, que sigue en uso, y recibe la vuelta
// desde Meta AI. El panel se puede agrandar a pantalla completa
struct ConLentes: ViewModifier {
    @State private var abierta = false
    @State private var compacta = true
    @State private var alto: CGFloat = 0
    @State private var falla: String?
    @State private var aviso: String?

    func body(content: Content) -> some View {
        content
            .onAppear { if falla == nil { falla = Self.inicio } }
            .accessibilityHidden(abierta && !compacta)
            .padding(.top, abierta && compacta ? alto : 0)
            .overlay(alignment: .top) {
                if abierta { panel.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { if compacta { alto = $0 } } }
            }
            .onReceive(NotificationCenter.default.publisher(for: .abrirLentes)) { _ in abrir() }
            .onOpenURL { url in
                let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
                guard q.contains(where: { $0.name == "metaWearablesAction" }) else { return }
                guard Self.inicio == nil else { abrir(); return }
                Task { aviso = await Lentes.recibir(url); abrir() }
            }
    }

    private func abrir() {
        // Conectar con Meta AI necesita explicaciones: eso va en grande
        if !abierta { compacta = falla == nil && Lentes.conectado }
        abierta = true
    }

    @ViewBuilder private var panel: some View {
        // Sin el kit iniciado, tocar Wearables.shared cierra la app
        if let falla {
            VStack(spacing: 24) {
                Text(falla)
                Button("Volver a Rito") { abierta = false }.frame(minHeight: 48)
            }
            .padding(24).frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(.systemBackground))
        } else {
            LentesVista(compacta: $compacta, aviso: aviso) { abierta = false }
        }
    }

    private static let inicio: String? = {
        Lentes.preparar()
    }()
}
