// Lentes Meta del jefe de cuadrilla: ver su cámara en el iPhone, sacar fotos y videos para el chat y transmitir en vivo
import AVFoundation
import Foundation
import MWDATCamera
import MWDATCore
import MWDATInputs
import SwiftUI
import UIKit

#if targetEnvironment(simulator)
import MWDATMockDevice
#endif

@MainActor
final class Lentes: ObservableObject {
    enum Paso { case detenido, conectando, permiso, enVivo, pausado, cerrando }

    @Published private(set) var registro: RegistrationState
    @Published private(set) var hayLentes = false
    @Published private(set) var paso = Paso.detenido
    @Published private(set) var imagen: UIImage?
    @Published private(set) var cuadros = 0
    @Published private(set) var segundos = 0
    @Published private(set) var bateria: Int?
    // Los lentes mandan el video por su propia red Wi-Fi. Para transmitirlo después, el iPhone tiene que seguir
    // con internet por la red celular: esta prueba lo mide
    @Published private(set) var internet: Bool?
    @Published var error: String?
    @Published private(set) var capturas: [Captura] = Captura.pendientes()
    @Published private(set) var sacandoFoto = false
    @Published private(set) var grabando: Int? // segundos
    @Published private(set) var transmitiendo = false
    @Published private(set) var viendo: Int?
    static let maxCapturas = 4 // lo que Rito revisa en un mensaje
    static var datos = DatosLentes()

    private let kit: WearablesInterface
    private let selector: AutoDeviceSelector
    private var sesion: DeviceSession?
    private var camara: MWDATCamera.Camera?
    private let avisosSesion = ListenerTokenBag()
    private let avisosVideo = ListenerTokenBag()
    private var tareas: [Task<Void, Never>] = []
    private var reloj: Task<Void, Never>?
    private var recibidos = 0
    private var grabadora: Grabadora?
    private var cerrandoVideo: Task<Void, Never>?
    private var transmision: Transmision?
    private var esperaFoto: Task<Void, Never>?
    @Published private(set) var conAudio = false // el micrófono de los lentes está llegando
    @Published private(set) var reportando = false
    @Published private(set) var cerrandoReporte = false
    @Published private(set) var dicho = ""
    @Published private(set) var hablaOficina = false
    @Published var silenciado = false
    @Published private(set) var botonListo = false
    @Published private(set) var sinMicrofono = false // no llegó sonido: se sigue solo con video
    private var pidioMicrofono = false
    private var reabrir = false
    private let parlante = Parlante()
    private var dictado: Dictado?
    private var toque: Task<Void, Never>?
    private var tareaBoton: Task<Void, Never>?
    @Published private(set) var videoSolo = false // el video lo empezó el botón: al terminarlo se manda
    private var finVoz: Task<Void, Never>?
    private var cierre: Task<Void, Never>? // el reporte que se está transcribiendo y mandando
    private var cerrada = false // se fue de esta pantalla

    // Una sola vez, al abrir la app: el kit tiene que estar listo antes de que Meta AI devuelva a la persona a Rito
    static func preparar() -> String? {
        do { try Wearables.configure() } catch { return "No se pudo iniciar el kit de Meta: \(error)" }
        #if targetEnvironment(simulator)
        simular()
        #endif
        return nil
    }

    static var conectado: Bool { Wearables.shared.registrationState == .registered }

    init() {
        kit = Wearables.shared
        selector = AutoDeviceSelector(wearables: kit)
        registro = kit.registrationState
        tareas.append(Task { [weak self, kit] in
            for await r in kit.registrationStateStream() { self?.registro = r }
        })
        tareas.append(Task { [weak self, selector] in
            for await id in selector.activeDeviceStream() { self?.hayLentes = id != nil }
        })
        // El micrófono sigue oyendo los parlantes un momento después del último sonido
        parlante.alVaciarse = { [weak self] in self?.pausarMicrofono(por: 0.5) }
    }

    deinit { tareas.forEach { $0.cancel() } }

    // MARK: Autorización en Meta AI

    static func recibir(_ url: URL) async -> String? {
        do { _ = try await Wearables.shared.handleUrl(url); return nil } catch { return "Meta AI no completó la conexión. Inténtalo de nuevo. (Detalle: \(error))" }
    }

    func conectar() async {
        error = nil
        do { try await kit.startRegistration() } catch { mostrar(error) }
    }

    func desconectar() async {
        error = nil
        detener()
        do { try await kit.startUnregistration() } catch { mostrar(error) }
    }

    // MARK: Video

    func verCamara(conMicrofono: Bool = true) async {
        guard paso == .detenido, !cerrada else { return }
        sinMicrofono = !conMicrofono
        error = nil
        paso = .conectando
        // Meta AI puede responder tarde: lo que llegue de una sesión anterior no debe tocar la actual
        var propia: DeviceSession?
        do {
            let s = try kit.createSession(deviceSelector: selector)
            sesion = s
            propia = s
            // Antes de start(), para no perder el primer aviso
            let estados = s.stateStream()
            s.statePublisher.listen { [weak self] e in Task { @MainActor in self?.cambio(e, de: s) } }.store(in: avisosSesion)
            s.errorPublisher.listen { [weak self] e in
                Task { @MainActor in if self?.sesion === s { self?.mostrar(e) } }
            }.store(in: avisosSesion)
            try s.start()
            for await e in estados {
                if e == .started { break }
                if e == .stopped { return }
            }
            guard vigente(s) else { return }
            let permiso = try await kit.checkPermissionStatus(.camera)
            guard vigente(s) else { return }
            if permiso != .granted {
                paso = .permiso
                let respuesta = try await kit.requestPermission(.camera)
                guard vigente(s) else { return }
                guard respuesta == .granted else {
                    error = "Falta el permiso de cámara. Autorízalo en Meta AI para ver el video."
                    detener()
                    return
                }
            }
            // El micrófono es aparte. Sin él se puede seguir con el video y las fotos
            var microfono = false
            if !sinMicrofono {
                microfono = try await kit.checkPermissionStatus(.microphone) == .granted
                guard vigente(s) else { return }
                if !microfono {
                    paso = .permiso
                    microfono = (try? await kit.requestPermission(.microphone)) == .granted
                    guard vigente(s) else { return }
                }
            }
            // Ahora, con el teléfono en la mano: después va a apretar el botón de los lentes sin mirarlo
            if microfono { _ = await Dictado.permiso() }
            guard vigente(s) else { return }
            paso = .conectando
            try transmitir(en: s, microfono: microfono)
            escucharBoton(en: s)
        } catch {
            if let propia, !vigente(propia) { return }
            mostrar(error)
            detener()
        }
    }

    private func vigente(_ s: DeviceSession) -> Bool { sesion === s && paso != .cerrando }

    private func transmitir(en s: DeviceSession, microfono: Bool) throws {
        var pedirAudio = microfono
        #if targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["LENTES_VOZ"] != nil { pedirAudio = false } // lo reemplaza simularVoz
        #endif
        pidioMicrofono = pedirAudio
        // Calidad media: 504 x 896. Con mala señal el kit la baja solo
        guard let c = try s.addCamera(config: StreamConfiguration(
            videoCodec: .raw, audioCodec: pedirAudio ? .pcm(sampleRate: .rate16000, numberOfChannels: 1) : nil, resolution: .medium, frameRate: 24)) else {
            error = "Los lentes no entregaron la cámara. Inténtalo de nuevo."
            detener()
            return
        }
        camara = c
        c.stream.statePublisher.listen { [weak self] e in Task { @MainActor in self?.cambio(e, de: c) } }.store(in: avisosVideo)
        c.stream.errorPublisher.listen { [weak self] e in
            Task { @MainActor in
                guard let self, self.camara === c else { return }
                // Pidiendo sonido, el kit no termina de partir si no le llega: se vuelve a abrir solo con video
                if self.pidioMicrofono, self.paso != .cerrando, e == .audioStreamingError || (e == .timeout && !self.conAudio) {
                    self.reabrir = true
                    self.detener()
                    return
                }
                self.mostrar(e)
            }
        }.store(in: avisosVideo)
        c.stream.audioFramePublisher.listen { [weak self] f in
            let b = f.pcmBuffer
            Task { @MainActor in if self?.camara === c { self?.llegoAudio(b) } }
        }.store(in: avisosVideo)
        c.stream.videoFramePublisher.listen { [weak self] f in
            guard let img = f.makeUIImage() else { return }
            Task { @MainActor in
                guard let self, self.camara === c, self.paso != .cerrando else { return }
                self.recibidos += 1
                self.imagen = img
                self.grabadora?.cuadro(img)
                self.transmision?.cuadro(img)
            }
        }.store(in: avisosVideo)
        c.stream.photoDataPublisher.listen { [weak self] d in
            Task { @MainActor in if self?.camara === c { self?.llegoFoto(d.data) } }
        }.store(in: avisosVideo)
        c.stream.start()
        parlante.encender()
        #if targetEnvironment(simulator)
        if microfono { simularVoz(c) }
        #endif
        medir()
    }

    // MARK: Botón de los lentes

    // Un toque: foto. Dos: empieza o termina el reporte hablado. Mantener: video hablado. Doble toque en la patilla: tareas
    private func escucharBoton(en s: DeviceSession) {
        guard let entradas = try? s.addInputs() else { return }
        entradas.statePublisher.listen { [weak self] e in
            Task { @MainActor in if self?.sesion === s { self?.botonListo = e == .active } }
        }.store(in: avisosSesion)
        tareaBoton?.cancel()
        tareaBoton = Task { [weak self] in
            for await e in entradas.events {
                guard let self, self.sesion === s else { return }
                switch e {
                case .capture(let tipo, _, _): self.apretar(tipo)
                case .select: self.leerTareas()
                default: break
                }
            }
        }
    }

    private func apretar(_ tipo: MWDATInputs.CapturePressType) {
        toque?.cancel()
        switch tipo {
        // Los lentes avisan un toque simple antes de uno doble: se espera un poco para no sacar una foto de más
        case .shortPress:
            toque = Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(450))
                if !Task.isCancelled { self?.sacarFoto() }
            }
        case .doublePress: alternarReporte()
        case .hold: alternarVideo()
        }
    }

    func leerTareas() {
        guard !reportando else { return }
        parlante.decir(Self.datos.tareas.isEmpty ? "No tienes tareas para hoy." : Self.datos.tareas)
    }

    // Mientras cuenta algo solo suenan tonos: una frase quedaría anotada como si la hubiera dicho el capataz
    private func avisar(_ texto: String) {
        error = texto
        guard reportando else { return parlante.decir(texto) }
        parlante.tono(330)
    }

    // MARK: Reporte hablado

    func alternarReporte() { reportando ? terminarReporte() : empezarReporte() }

    // El video del botón va con voz: al apretar de nuevo se manda, salvo que ya se estuviera contando algo
    func alternarVideo() {
        if grabadora == nil {
            let solo = !reportando
            grabar()
            guard grabadora != nil else { return }
            videoSolo = solo
            if solo { empezarReporte() }
        } else if videoSolo {
            terminarReporte()
        } else {
            terminarVideo()
        }
    }

    func empezarReporte() {
        guard paso == .enVivo, !reportando, !cerrandoReporte else { return }
        guard conAudio else {
            error = "No llega el sonido del micrófono de los lentes. Apaga la cámara, vuelve a encenderla y autoriza el micrófono en Meta AI."
            parlante.decir("No tengo el micrófono de los lentes.")
            return
        }
        error = nil
        dicho = ""
        escuchando(true)
        Task {
            guard await Dictado.permiso() else {
                escuchando(false)
                error = "Falta un permiso. En Ajustes, Rito Lentes, activa Reconocimiento de voz."
                return
            }
            guard reportando, !cerrandoReporte else { return }
            // Empieza a escuchar cuando termina el aviso, para no anotar su propia voz
            parlante.decir("Te escucho.") { [weak self] in self?.dictar() }
        }
    }

    private func dictar() {
        guard reportando, !cerrandoReporte, dictado == nil else { return }
        dictado = Dictado(conInternet: internet != false) { [weak self] t in Task { @MainActor in self?.dicho = t } }
        guard dictado != nil else {
            escuchando(false)
            error = "Sin internet este iPhone no puede pasar tu voz a texto. Saca las fotos y escribe el mensaje en Rito."
            parlante.decir("Sin internet no puedo anotar tu voz. Tus fotos quedan guardadas.")
            return
        }
        parlante.tono()
    }

    // Mientras cuenta algo se callan oficina técnica y la voz de Rito
    private func escuchando(_ si: Bool) {
        guard si != reportando else { return }
        reportando = si
        if si {
            parlante.vaciar()
            hablaOficina = false
        } else {
            videoSolo = false
        }
        transmision?.reportando(si)
        Entregas.web?("escuchando", ["si": si])
    }

    // Lo que contó se manda siempre, también si se cortó la cámara o cerró la pantalla a la mitad
    func terminarReporte(porCorte: Bool = false) {
        guard reportando, !cerrandoReporte else { return }
        cerrandoReporte = true
        let d = dictado
        dictado = nil
        videoSolo = false
        parlante.callar()
        if !porCorte { parlante.tono(660) }
        terminarVideo()
        var permiso = UIBackgroundTaskIdentifier.invalid
        permiso = UIApplication.shared.beginBackgroundTask { UIApplication.shared.endBackgroundTask(permiso) }
        cierre = Task {
            let voz = await d?.terminar()
            await esperarCapturas()
            let cs = capturas
            var final = "No te escuché. Inténtalo de nuevo."
            if let voz {
                capturas = []
                if await Entregas.mandar(cs, voz: voz) {
                    final = internet == false ? "Guardado. Lo mando cuando vuelva la señal." : voz.texto.isEmpty ? "Mandé tu nota de voz, pero no pude pasarla a texto." : "Listo, se lo paso a Rito."
                } else {
                    capturas = cs + capturas
                    final = "No pude pasarlo al chat. Vuelve a contarlo."
                    error = final
                }
            } else if !cs.isEmpty {
                final = "No te escuché, pero guardé lo que sacaste."
            }
            escuchando(false)
            cerrandoReporte = false
            if porCorte { if voz != nil, error == nil { error = "Se cortó la cámara. Mandé lo que alcanzaste a contar." } } else { parlante.decir(final) }
            UIApplication.shared.endBackgroundTask(permiso)
        }
    }

    // La foto recién pedida y el video que se está cerrando demoran un poco
    private func esperarCapturas() async {
        for _ in 0..<100 where sacandoFoto { try? await Task.sleep(for: .milliseconds(100)) }
        await cerrandoVideo?.value
    }

    // MARK: Conversación con oficina técnica

    // Quien lleva los lentes no mira el teléfono: se entera al oído de que lo están viendo
    private func cambioViendo(_ n: Int?) {
        guard transmitiendo else { return }
        if (viendo ?? 0) == 0, (n ?? 0) > 0 {
            if reportando { parlante.tono(520); transmision?.reportando(true) } else { parlante.decir("Oficina técnica te está viendo\(conAudio && !silenciado ? " y escuchando" : "").") }
        }
        viendo = n
    }

    private func llegoAudio(_ b: AVAudioPCMBuffer) {
        conAudio = true
        // Los parlantes de los lentes son abiertos: mientras habla oficina, el micrófono la oye a ella. Sin esta pausa
        // escucharía su propio eco y su voz quedaría anotada en el reporte
        guard !hablaOficina else { return }
        dictado?.agregar(b)
        if !silenciado, let d = Pcm.empacar(b) { transmision?.audio(d) }
    }

    private func llegoVoz(_ d: Data) {
        guard transmitiendo, !reportando, let b = Pcm.desempacar(d) else { return }
        hablaOficina = true
        parlante.reproducir(b)
        pausarMicrofono(por: 2.5) // lo normal es que termine antes, al vaciarse el parlante
    }

    private func pausarMicrofono(por segundos: Double) {
        finVoz?.cancel()
        finVoz = Task { [weak self] in
            try? await Task.sleep(for: .seconds(segundos))
            if !Task.isCancelled { self?.hablaOficina = false }
        }
    }

    // MARK: Fotos, videos y transmisión

    var lleno: Bool { capturas.count + (grabando == nil ? 0 : 1) >= Self.maxCapturas }

    func sacarFoto() {
        guard paso == .enVivo, !sacandoFoto, let camara else { return }
        guard !lleno else { avisar("Ya tienes \(Self.maxCapturas). Mándalas antes de sacar más."); return }
        error = nil
        sacandoFoto = camara.stream.capturePhoto(format: .jpeg)
        guard sacandoFoto else { avisar("Los lentes no pudieron sacar la foto. Inténtalo de nuevo."); return }
        esperaFoto = Task { [weak self] in
            try? await Task.sleep(for: .seconds(10))
            guard let self, !Task.isCancelled, self.sacandoFoto else { return }
            self.sacandoFoto = false
            self.avisar("La foto no llegó desde los lentes. Inténtalo de nuevo.")
        }
    }

    private func llegoFoto(_ d: Data) {
        guard sacandoFoto else { return }
        sacandoFoto = false
        esperaFoto?.cancel()
        let url = Captura.ruta("jpg")
        guard let img = UIImage(data: d), (try? d.write(to: url)) != nil else {
            avisar("No se pudo guardar la foto. Inténtalo de nuevo.")
            return
        }
        capturas.append(Captura(url: url, mini: img.preparingThumbnail(of: CGSize(width: 200, height: 200 * img.size.height / img.size.width)) ?? img, video: false))
        parlante.tono()
    }

    func grabar() {
        guard paso == .enVivo, grabadora == nil else { return }
        guard !lleno else { avisar("Ya tienes \(Self.maxCapturas). Mándalas antes de grabar."); return }
        error = nil
        videoSolo = false
        let g = Grabadora()
        g.empezar()
        grabadora = g
        grabando = 0
    }

    func terminarVideo() {
        guard let g = grabadora else { return }
        grabadora = nil
        grabando = nil
        cerrandoVideo = Task {
            if let c = await g.terminar() { capturas.append(c) } else { avisar("No se pudo guardar el video. Grábalo de nuevo.") }
        }
    }

    func quitar(_ c: Captura) {
        capturas.removeAll { $0.id == c.id }
        try? FileManager.default.removeItem(at: c.url)
    }

    // Al cerrar la pantalla: termina lo que estaba a medias y pasa al chat lo que quedó. Si algo falla sigue en el
    // teléfono, y aparece al volver a abrir los lentes
    func entregar() async {
        cerrada = true
        reabrir = false
        terminarReporte()
        terminarVideo()
        transmitirEnVivo(false)
        await cierre?.value
        await esperarCapturas()
        detener()
        if !capturas.isEmpty, await Entregas.mandar(capturas) { capturas = [] }
    }

    // Con el chat a la vista, lo que se saca pasa altiro al mensaje. Si falla queda en la tira, con su botón
    @Published private(set) var noPaso = false
    func pasarAlChat() async {
        guard !capturas.isEmpty, !reportando, !cerrandoReporte, !sacandoFoto, grabando == nil, !cerrada else { return }
        await cerrandoVideo?.value
        let cs = capturas
        guard !cs.isEmpty, !reportando else { return }
        capturas = []
        noPaso = !(await Entregas.mandar(cs))
        if noPaso {
            capturas = cs + capturas
            error = "No pude pasarlo al chat. Inténtalo de nuevo."
        }
    }

    func transmitirEnVivo(_ si: Bool) {
        transmision?.terminar()
        transmision = nil
        transmitiendo = false
        viendo = nil
        hablaOficina = false
        guard si, paso == .enVivo else { return }
        error = nil
        let t = Transmision(datos: Self.datos, avisar: { [weak self] n in
            Task { @MainActor in self?.cambioViendo(n) }
        }, alHablar: { [weak self] d in Task { @MainActor in self?.llegoVoz(d) } }, alOcupado: { [weak self] in
            Task { @MainActor in
                guard let self, self.transmitiendo else { return }
                self.transmitirEnVivo(false)
                self.error = "Ya se está transmitiendo como \(Self.datos.nombre) desde otro teléfono."
            }
        })
        transmision = t
        transmitiendo = true
    }

    func detener() {
        terminarReporte(porCorte: true)
        terminarVideo()
        transmitirEnVivo(false)
        guard let s = sesion else { limpiar(); return }
        paso = .cerrando
        imagen = nil
        s.state == .stopped ? limpiar() : s.stop() // también detiene la cámara; el aviso .stopped limpia
        if s.state == .idle { limpiar() }
    }

    private func cambio(_ e: DeviceSessionState, de s: DeviceSession) {
        guard sesion === s else { return }
        if e == .stopped { limpiar() }
    }

    private func cambio(_ e: StreamState, de c: MWDATCamera.Camera) {
        guard camara === c, paso != .cerrando else { return }
        switch e {
        case .streaming:
            paso = .enVivo
            error = nil
        case .paused: paso = .pausado
        case .stopped: detener()
        default: break
        }
    }

    private func limpiar() {
        terminarReporte(porCorte: true)
        terminarVideo()
        transmitirEnVivo(false)
        esperaFoto?.cancel()
        sacandoFoto = false
        tareaBoton?.cancel()
        toque?.cancel()
        botonListo = false
        conAudio = false
        silenciado = false
        if sesion != nil { parlante.apagar() }
        reloj?.cancel()
        avisosVideo.clear()
        avisosSesion.clear()
        camara = nil
        sesion = nil
        imagen = nil
        bateria = nil
        internet = nil
        cuadros = 0
        paso = .detenido
        if reabrir {
            reabrir = false
            guard !cerrada, UIApplication.shared.applicationState != .background else { return }
            Task { await verCamara(conMicrofono: false) }
        }
    }

    private func medir() {
        reloj?.cancel()
        segundos = 0
        recibidos = 0
        reloj = Task { [weak self] in
            var vuelta = 0
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1))
                guard let self, !Task.isCancelled else { return }
                self.cuadros = self.recibidos
                self.recibidos = 0
                if self.paso == .enVivo { self.segundos += 1 }
                if let g = self.grabando {
                    self.grabando = g + 1
                    if g + 1 >= Grabadora.maximo {
                        self.parlante.tono(660)
                        self.videoSolo ? self.terminarReporte() : self.terminarVideo()
                    }
                }
                self.bateria = self.selector.activeDevice.flatMap { self.kit.deviceForIdentifier($0)?.batteryLevel }
                if vuelta % 5 == 0 { Task { await self.probarInternet() } }
                vuelta += 1
            }
        }
    }

    private func probarInternet() async {
        var r = URLRequest(url: Self.datos.base.appendingPathComponent("api/settings"))
        r.timeoutInterval = 4
        r.cachePolicy = .reloadIgnoringLocalCacheData
        let ok = ((try? await URLSession.shared.data(for: r))?.1 as? HTTPURLResponse)?.statusCode == 200
        if camara != nil { internet = ok }
    }

    private func mostrar(_ e: Error) {
        // Al cerrar a propósito el kit todavía puede avisar que se cortó: no es una falla
        guard paso != .cerrando else { return }
        switch e {
        case StreamError.localNetworkPermissionDenied:
            error = "Falta un permiso. En Ajustes, Rito Lentes, activa Red local."
        case StreamError.hingesClosed: error = "Abre las patillas de los lentes y vuelve a intentarlo."
        case StreamError.batteryLow: error = "Los lentes tienen poca batería. Cárgalos y vuelve a intentarlo."
        case StreamError.thermalHot: error = "Los lentes están muy calientes. Déjalos enfriar unos minutos."
        case DeviceSessionError.deviceNotWorn: error = "Ponte los lentes y vuelve a intentarlo."
        case DeviceSessionError.dwaOutOfStuRange: return // advertencia del kit, no corta nada
        case DeviceSessionError.datAppOnTheGlassesUpdateRequired: error = "Actualiza los lentes en Meta AI y vuelve a intentarlo."
        case DeviceSessionError.noEligibleDevice, StreamError.deviceNotConnected:
            error = "No se pudo conectar con los lentes. Póntelos, revisa que aparezcan conectados en Meta AI y vuelve a intentarlo."
        case RegistrationError.metaAINotInstalled, UnregistrationError.metaAINotInstalled, PermissionError.metaAINotInstalled:
            error = "Instala la app Meta AI y conecta ahí tus lentes primero."
        // Es una prueba: el detalle del kit a la vista sirve para saber qué falló
        default: error = "Algo falló con los lentes. Inténtalo de nuevo. (Detalle: \(e))"
        }
    }

    #if targetEnvironment(simulator)
    private static var simulados: MockGlasses?
    // Los lentes simulados no entregan audio: LENTES_VOZ es un archivo que hace de micrófono, en repetición
    private func simularVoz(_ c: MWDATCamera.Camera) {
        guard let ruta = ProcessInfo.processInfo.environment["LENTES_VOZ"],
              let a = try? AVAudioFile(forReading: URL(fileURLWithPath: ruta), commonFormat: .pcmFormatFloat32, interleaved: false) else { return }
        Task { [weak self] in
            while self?.camara === c {
                guard let b = AVAudioPCMBuffer(pcmFormat: a.processingFormat, frameCapacity: 1600) else { return }
                if (try? a.read(into: b, frameCount: 1600)) == nil || b.frameLength == 0 { a.framePosition = 0; continue }
                self?.llegoAudio(b)
                try? await Task.sleep(for: .milliseconds(100))
            }
        }
    }

    // El botón de los lentes se aprieta desde el Mac: xcrun simctl spawn booted notifyutil -p rito.boton.foto
    // (o .reporte, .video, .tareas)
    private static func oirBotonSimulado() {
        let botones: [(String, (MockGlasses) -> Void)] = [
            ("foto", { $0.services.input.capture(pressType: .shortPress) }),
            ("reporte", { g in
                g.services.input.capture(pressType: .shortPress) // los lentes reales avisan los dos
                g.services.input.capture(pressType: .doublePress)
            }),
            ("video", { $0.services.input.capture(pressType: .hold) }),
            ("tareas", { $0.services.input.select() }),
        ]
        for (nombre, hacer) in botones {
            Task { @MainActor in
                for await _ in NotificationCenter.default.notifications(named: .init("rito.boton.\(nombre)")) { if let g = simulados { hacer(g) } }
            }
            CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), nil, { _, _, n, _, _ in
                if let n { NotificationCenter.default.post(name: .init(n.rawValue as String), object: nil) }
            }, "rito.boton.\(nombre)" as CFString, nil, .deliverImmediately)
        }
    }

    // En el simulador se usan lentes simulados. LENTES_VIDEO es un video HEVC del Mac que hace de cámara
    private static func simular() {
        let ruta = ProcessInfo.processInfo.environment["LENTES_VIDEO"]
        let nuevo = ProcessInfo.processInfo.environment["LENTES_SIN_REGISTRO"] != nil
        let mock = MockDeviceKit.shared
        mock.enable(config: MockDeviceKitConfig(initiallyRegistered: !nuevo, initialPermissionsGranted: true))
        guard let g = try? mock.pairGlasses(model: .rayBanMeta) else { return }
        g.powerOn()
        g.unfold()
        g.don()
        if let ruta { g.services.camera.setCameraFeed(fileURL: URL(fileURLWithPath: ruta)) }
        Self.simulados = g
        oirBotonSimulado()
        if let foto = ProcessInfo.processInfo.environment["LENTES_FOTO"] { g.services.camera.setCapturedImage(fileURL: URL(fileURLWithPath: foto)) }
    }
    #endif
}
