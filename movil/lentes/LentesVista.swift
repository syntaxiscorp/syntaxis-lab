import SwiftUI

struct LentesVista: View {
    @StateObject private var lentes = Lentes()
    @Binding var compacta: Bool
    @Environment(\.scenePhase) private var fase
    // Lo que falló al volver de Meta AI. Deja de importar apenas la cuenta queda conectada
    let aviso: String?
    let cerrar: () -> Void
    @State private var saliendo = false
    @State private var revisando: Captura?
    @State private var tecleando = false

    // design/tokens.json: ink, primary, accent, nav-2 y line-strong
    private let tinta = Color(red: 14 / 255, green: 26 / 255, blue: 43 / 255)
    private let azul = Color(red: 31 / 255, green: 79 / 255, blue: 209 / 255)
    private let amarillo = Color(red: 242 / 255, green: 180 / 255, blue: 0)
    private let marino = Color(red: 29 / 255, green: 46 / 255, blue: 71 / 255)
    private let linea = Color(red: 118 / 255, green: 134 / 255, blue: 155 / 255)

    var body: some View {
        Group {
            if !compacta { completa } else if tecleando { franja } else { panel }
        }
        .padding(.top, margen.top)
        .padding(.bottom, compacta ? 0 : margen.bottom)
        .frame(maxWidth: .infinity, maxHeight: compacta ? nil : .infinity)
        .foregroundStyle(.white)
        .background(tinta)
        .environment(\.colorScheme, .dark)
        .sheet(item: $revisando) { c in revision(c) }
        // Con la app en segundo plano el video se corta: se cierra ordenadamente. Al pedir permiso no, porque ahí
        // la persona pasa a Meta AI y vuelve
        .onChange(of: fase) { _, f in
            if f == .background, lentes.paso == .enVivo || lentes.paso == .pausado { lentes.detener() }
        }
        .task(id: lentes.registro) { if lentes.registro == .registered { await Lentes.datos.enrolar(true) } }
        .onChange(of: lentes.registro) { antes, _ in if antes == .registered { Task { await Lentes.datos.enrolar(false) } } }
        .onChange(of: lentes.paso) { _, p in
            UIApplication.shared.isIdleTimerDisabled = p == .enVivo
            // Si se bloqueó el iPhone mientras conectaba, la cámara no debe quedar encendida sin nadie mirando
            if p == .enVivo, fase == .background { lentes.detener() }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in tecleando = true }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in tecleando = false }
        .onAppear { contarAlChat() }
        .onChange(of: conMicrofono) { contarAlChat() }
        .onReceive(NotificationCenter.default.publisher(for: .abrirLentes)) { _ in contarAlChat() }
        .onReceive(NotificationCenter.default.publisher(for: .contarLentes)) { _ in lentes.alternarReporte() }
        // Se prueba cada vez que cambia algo que lo impedía
        .task(id: "\(compacta)\(lentes.capturas.count)\(lentes.reportando)\(lentes.cerrandoReporte)\(lentes.sacandoFoto)") {
            if compacta, !lentes.noPaso { Task { await lentes.pasarAlChat() } }
        }
        .onDisappear {
            UIApplication.shared.isIdleTimerDisabled = false
            Entregas.web?("panel", ["abierto": false, "microfono": false])
        }
    }

    private var conMicrofono: Bool { lentes.paso == .enVivo && lentes.conAudio }
    private func contarAlChat() { Entregas.web?("panel", ["abierto": true, "microfono": conMicrofono]) }

    // La app dibuja bajo la barra de estado: el margen se pide a la ventana
    private var margen: UIEdgeInsets {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first?.safeAreaInsets ?? .zero
    }

    private var alerta: String? { lentes.error ?? (lentes.registro == .registered ? nil : aviso) }
    private func alertaVista(_ e: String) -> some View {
        Label(e, systemImage: "exclamationmark.triangle.fill")
            .foregroundStyle(tinta).padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(amarillo, in: RoundedRectangle(cornerRadius: 4))
    }

    private var completa: some View {
        VStack(spacing: 16) {
            HStack {
                Text("Lentes Meta").font(.title2.bold()).accessibilityAddTraits(.isHeader)
                Spacer()
                Button { compacta = true } label: { Text("Ver mi chat").font(.headline).padding(.horizontal, 12).frame(minHeight: 48) }
                    .overlay { RoundedRectangle(cornerRadius: 4).stroke(linea) }.disabled(saliendo)
                equis
            }
            pantalla
            if let e = alerta { alertaVista(e) }
            if lentes.reportando { reporte }
            if lentes.transmitiendo { transmitiendo }
            if !lentes.capturas.isEmpty && !lentes.reportando { tira }
            if saliendo { Label("Guardando lo último que sacaste…", systemImage: "hourglass").font(.headline) }
            controles.disabled(saliendo)
        }
        .padding(16)
    }

    private var equis: some View {
        Button { salir() } label: {
            Image(systemName: "xmark").font(.title3.bold()).frame(width: 48, height: 48)
        }.accessibilityLabel("Cerrar lentes").disabled(saliendo)
    }

    // MARK: Panel sobre el chat

    private var panel: some View {
        VStack(spacing: 8) {
            HStack(alignment: .top, spacing: 12) {
                Button { compacta = false } label: {
                    ZStack {
                        Color.black
                        if let img = lentes.imagen {
                            Image(uiImage: img).resizable().scaledToFill().opacity(lentes.paso == .pausado ? 0.4 : 1)
                        } else if lentes.paso != .detenido {
                            ProgressView().tint(.white)
                        } else {
                            Image(systemName: "eyeglasses").font(.title)
                        }
                    }
                    .frame(width: 96, height: 160).clipShape(RoundedRectangle(cornerRadius: 4))
                    .overlay(alignment: .bottomTrailing) {
                        Image(systemName: "arrow.up.left.and.arrow.down.right").font(.footnote.bold()).padding(6).background(tinta.opacity(0.8))
                    }
                }.accessibilityLabel("Agrandar la imagen de los lentes")
                VStack(spacing: 8) {
                    HStack {
                        Text(estado).font(.headline).lineLimit(2).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .leading)
                        equis
                    }
                    if lentes.paso == .enVivo {
                        HStack(spacing: 8) { fotoYVideo }
                        contar
                    } else if lentes.paso == .detenido, lentes.registro == .registered {
                        boton("Ver cámara", azul) { Task { await lentes.verCamara() } }
                            .disabled(!lentes.hayLentes || saliendo).opacity(lentes.hayLentes ? 1 : 0.5)
                    } else if lentes.registro != .registered {
                        boton("Conectar con Meta AI", azul) { compacta = false }
                    }
                }
            }
            if let e = alerta { alertaVista(e) }
            if lentes.reportando, !lentes.dicho.isEmpty { Text(lentes.dicho).font(.body).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading) }
            if lentes.transmitiendo {
                HStack(spacing: 8) {
                    Label(avisoVivo, systemImage: lentes.hablaOficina ? "speaker.wave.2.fill" : "dot.radiowaves.left.and.right")
                        .font(.callout.bold()).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
                    Button { lentes.silenciado.toggle() } label: {
                        Image(systemName: lentes.silenciado ? "mic.slash.fill" : "mic.fill").frame(width: 48, height: 48)
                    }.accessibilityLabel(lentes.silenciado ? "Activar mi micrófono" : "Silenciar mi micrófono")
                    Button { lentes.transmitirEnVivo(false) } label: { Text("Cortar").font(.headline).padding(.horizontal, 12).frame(minHeight: 48) }
                        .overlay { RoundedRectangle(cornerRadius: 4).stroke(linea) }.accessibilityLabel("Dejar de transmitir")
                }
                .padding(.leading, 12).background(marino, in: RoundedRectangle(cornerRadius: 4))
            }
            if lentes.noPaso && !lentes.capturas.isEmpty && !lentes.reportando {
                boton("Pasar al chat lo que saqué (\(lentes.capturas.count))", azul) { Task { await lentes.pasarAlChat() } }
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 8)
    }

    // Escribiendo, el teclado ya ocupa media pantalla: queda lo justo para saber que la cámara sigue encendida
    private var franja: some View {
        HStack(spacing: 12) {
            if let img = lentes.imagen {
                Image(uiImage: img).resizable().scaledToFill().frame(width: 40, height: 40).clipShape(RoundedRectangle(cornerRadius: 4)).accessibilityHidden(true)
            }
            Text(lentes.transmitiendo ? avisoVivo : alerta ?? estado).font(.headline).lineLimit(2).minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        }
        .padding(.horizontal, 12).padding(.vertical, 4)
    }

    private var avisoVivo: String {
        if lentes.hablaOficina { return "Oficina técnica te habla" }
        guard let n = lentes.viendo else { return "En vivo, conectando…" }
        return "En vivo\(lentes.silenciado ? ", sin sonido" : ""). " + (n == 0 ? "Nadie mira aún" : n == 1 ? "Te mira 1 persona" : "Te miran \(n) personas")
    }

    private var estado: String {
        if saliendo { return "Guardando lo último…" }
        if lentes.cerrandoReporte { return "Mandando lo que contaste…" }
        if lentes.reportando { return "Te escucho" }
        switch lentes.paso {
        case .conectando: return "Conectando. Si el iPhone lo pide, toca Unirse"
        case .permiso: return "Autoriza la cámara en Meta AI"
        case .cerrando: return "Apagando la cámara…"
        case .pausado: return "En pausa"
        case .enVivo: return lentes.sinMicrofono ? "Cámara encendida, sin sonido" : "Cámara encendida"
        case .detenido: return lentes.registro != .registered ? "Lentes sin conectar" : lentes.hayLentes ? "Lentes listos" : "No encuentro los lentes. Póntelos"
        }
    }

    @ViewBuilder private var pantalla: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 4).fill(.black)
            if let img = lentes.imagen {
                Image(uiImage: img).resizable().scaledToFit().opacity(lentes.paso == .pausado ? 0.4 : 1)
                    .accessibilityLabel(lentes.paso == .pausado ? "Video en pausa" : "Video en vivo de los lentes")
            } else {
                VStack(spacing: 12) {
                    if lentes.paso != .detenido { ProgressView().tint(.white) }
                    Text(mensaje).multilineTextAlignment(.center).padding(.horizontal, 24)
                }
            }
        }
        .overlay(alignment: .topLeading) {
            if lentes.paso == .enVivo || lentes.paso == .pausado { medidas.padding(8) }
        }
        .frame(maxHeight: .infinity)
    }

    private var medidas: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(lentes.paso == .pausado ? "En pausa" : "En vivo · \(lentes.segundos / 60):\(String(format: "%02d", lentes.segundos % 60))").bold()
            if let i = lentes.imagen { Text("\(Int(i.size.width * i.scale)) × \(Int(i.size.height * i.scale)) · \(lentes.cuadros) cuadros/s") }
            if let b = lentes.bateria { Text("Batería de los lentes: \(b)%") }
            Text("Internet: \(lentes.internet.map { $0 ? "sí" : "no" } ?? "probando…")")
        }
        .font(.callout.monospacedDigit()).padding(10)
        .background(.black.opacity(0.75), in: RoundedRectangle(cornerRadius: 4))
        .accessibilityElement(children: .combine)
    }

    private var mensaje: String {
        switch lentes.paso {
        case .conectando: return "Conectando con los lentes. Si el iPhone pide unirse a su red Wi-Fi, toca Unirse."
        case .permiso: return "Autoriza la cámara en Meta AI y vuelve a Rito Lentes."
        case .cerrando: return "Cerrando la conexión…"
        case .enVivo, .pausado: return "Esperando la imagen…"
        case .detenido:
            if lentes.registro != .registered { return "Primero conecta Rito Lentes con tu cuenta en la app Meta AI." }
            return lentes.hayLentes ? "Lentes listos." : "No encuentro los lentes. Ábrelos, póntelos y revisa que aparezcan conectados en Meta AI."
        }
    }

    private var ocupado: Bool { lentes.paso == .cerrando || lentes.sacandoFoto || lentes.cerrandoReporte }

    @ViewBuilder private var controles: some View {
        if lentes.registro != .registered {
            boton(lentes.registro == .registering ? "Esperando a Meta AI…" : "Conectar con Meta AI", azul) { Task { await lentes.conectar() } }
                .disabled(lentes.registro == .registering)
        } else if lentes.paso == .detenido {
            boton("Ver cámara", azul) { Task { await lentes.verCamara() } }
                .disabled(!lentes.hayLentes).opacity(lentes.hayLentes ? 1 : 0.5)
            boton("Desconectar de Meta AI", marino, borde: true) { Task { await lentes.desconectar() } }
        } else {
            if lentes.paso == .enVivo {
                HStack(spacing: 8) { fotoYVideo }
                contar
                if lentes.sinMicrofono {
                    Text("Los lentes no mandan sonido: puedes sacar fotos y video, pero no contar ni conversar. Apaga la cámara y vuelve a encenderla para reintentar.").font(.callout).multilineTextAlignment(.center)
                }
                if lentes.botonListo && !lentes.sinMicrofono && (lentes.reportando || !lentes.transmitiendo) {
                    Text(lentes.videoSolo ? "Mantén apretado de nuevo el botón de los lentes para mandarlo. Máximo 30 segundos."
                        : lentes.reportando ? "Botón de los lentes: un toque, foto. Dos toques, terminar y mandar."
                        : "Botón de los lentes: un toque, foto. Dos toques, contar lo que hiciste. Mantener apretado, video hablado.").font(.callout).multilineTextAlignment(.center)
                }
            }
            // En pausa la transmisión sigue abierta: siempre tiene que poder cortarla
            if lentes.paso == .enVivo || lentes.transmitiendo {
                HStack(spacing: 8) {
                    boton(!lentes.transmitiendo ? "Transmitir" : "Dejar de transmitir", marino, borde: true) {
                        lentes.transmitirEnVivo(!lentes.transmitiendo)
                    }
                    if lentes.transmitiendo {
                        boton(lentes.silenciado ? "Activar mi micrófono" : "Silenciar mi micrófono", marino, borde: true) { lentes.silenciado.toggle() }
                    } else {
                        boton("Oír mis tareas", marino, borde: true) { lentes.leerTareas() }
                    }
                }
            }
            boton(lentes.paso == .cerrando ? "Deteniendo…" : "Apagar cámara", marino, borde: true) { lentes.detener() }
                .disabled(ocupado).opacity(ocupado ? 0.5 : 1)
        }
    }

    @ViewBuilder private var fotoYVideo: some View {
        boton(lentes.sacandoFoto ? "Sacando…" : "Foto", azul) { lentes.sacarFoto() }
            .disabled(lentes.sacandoFoto || lentes.lleno).opacity(lentes.sacandoFoto || lentes.lleno ? 0.5 : 1)
        if let g = lentes.grabando {
            boton(lentes.videoSolo ? "Mandar · \(g) s" : "Terminar · \(g) s", azul) { lentes.alternarVideo() }
        } else {
            boton("Grabar video", azul) { lentes.grabar() }.disabled(lentes.lleno).opacity(lentes.lleno ? 0.5 : 1)
        }
    }

    private var contar: some View {
        Button { lentes.alternarReporte() } label: {
            Text(lentes.cerrandoReporte ? "Mandando…" : lentes.reportando ? "Terminar y mandar" : "Contar lo que hice").font(.headline).frame(maxWidth: .infinity, minHeight: 52)
        }
        .foregroundStyle(tinta).background(amarillo, in: RoundedRectangle(cornerRadius: 4))
        .disabled(lentes.cerrandoReporte).opacity(lentes.cerrandoReporte ? 0.5 : 1)
    }

    private func salir() {
        saliendo = true
        Task {
            await lentes.entregar()
            cerrar()
        }
    }

    private var reporte: some View {
        VStack(alignment: .leading, spacing: 4) {
            Label(lentes.cerrandoReporte ? "Guardando lo que contaste…" : "Te escucho", systemImage: "waveform").font(.headline)
            Text(lentes.dicho.isEmpty ? "Cuenta qué terminaste y saca las fotos que quieras." : lentes.dicho).font(.body).lineLimit(4)
        }
        .padding(12).frame(maxWidth: .infinity, alignment: .leading).background(marino, in: RoundedRectangle(cornerRadius: 4))
    }

    private var transmitiendo: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Label(lentes.hablaOficina ? "Oficina técnica te habla" : "Transmitiendo", systemImage: lentes.hablaOficina ? "speaker.wave.2.fill" : "dot.radiowaves.left.and.right").font(.headline)
                Text(lentes.conAudio && !lentes.silenciado ? "Te ven y te escuchan como \(Lentes.datos.nombre)" : "Te ven como \(Lentes.datos.nombre), sin sonido").font(.callout)
            }
            Spacer()
            Text(lentes.viendo.map { $0 == 0 ? "Nadie mira aún" : $0 == 1 ? "1 persona mirando" : "\($0) personas mirando" } ?? "Conectando…")
                .font(.callout.bold()).multilineTextAlignment(.trailing)
        }
        .padding(12).background(marino, in: RoundedRectangle(cornerRadius: 4))
    }

    // Se mira en grande antes de quitarla: con guantes es fácil tocar una miniatura sin querer
    private func revision(_ c: Captura) -> some View {
        VStack(spacing: 16) {
            Image(uiImage: c.video ? c.mini : UIImage(contentsOfFile: c.url.path) ?? c.mini).resizable().scaledToFit()
                .frame(maxHeight: .infinity).accessibilityLabel(c.video ? "Primer cuadro del video" : "Foto")
            if c.video { Text("Primer cuadro del video").font(.callout) }
            boton("Conservar", azul) { revisando = nil }
            boton(c.video ? "Quitar video" : "Quitar foto", marino, borde: true) { lentes.quitar(c); revisando = nil }
        }
        .padding(16).frame(maxWidth: .infinity, maxHeight: .infinity).foregroundStyle(.white).background(tinta)
    }

    // Lo que ya sacó: al volver a Rito queda en el mensaje para cerrar la tarea
    private var tira: some View {
        HStack(spacing: 8) {
            ForEach(lentes.capturas) { c in
                Button { revisando = c } label: {
                    Image(uiImage: c.mini).resizable().scaledToFill().frame(width: 52, height: 52).clipped()
                        .overlay(alignment: .bottomLeading) { if c.video { Image(systemName: "video.fill").font(.caption).padding(3).background(tinta) } }
                        .clipShape(RoundedRectangle(cornerRadius: 4))
                }.accessibilityLabel(c.video ? "Revisar video" : "Revisar foto")
            }
            Button { salir() } label: { Text("Usar en una tarea").font(.headline).frame(maxWidth: .infinity, minHeight: 52) }
                .foregroundStyle(tinta).background(amarillo, in: RoundedRectangle(cornerRadius: 4)).disabled(saliendo)
        }
    }

    private func boton(_ texto: String, _ color: Color, borde: Bool = false, _ accion: @escaping () -> Void) -> some View {
        Button(action: accion) { Text(texto).font(.headline).frame(maxWidth: .infinity, minHeight: 52) }
            .background(color, in: RoundedRectangle(cornerRadius: 4))
            .overlay { if borde { RoundedRectangle(cornerRadius: 4).stroke(linea) } }
    }
}
