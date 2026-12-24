// El audio de los lentes. Lo que oye el micrófono llega junto con el video (PCM de 16 kHz), sin pasar por el modo
// llamada de Bluetooth; por eso los parlantes de los lentes siguen disponibles para hablarle al capataz
import AVFoundation
import Speech

enum Pcm {
    static let formato = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 16000, channels: 1, interleaved: false)!

    // 16 bits con un encabezado de 2 bytes: 1 = audio. Los cuadros de video son JPEG y parten con FF D8
    static func empacar(_ b: AVAudioPCMBuffer) -> Data? {
        guard let x = b.floatChannelData?[0], b.frameLength > 0, b.format.sampleRate == 16000 else { return nil }
        let salto = b.stride
        var d = Data([1, 0])
        d.reserveCapacity(2 + Int(b.frameLength) * 2)
        for i in 0..<Int(b.frameLength) {
            withUnsafeBytes(of: Int16(max(-1, min(1, x[i * salto])) * 32767).littleEndian) { d.append(contentsOf: $0) }
        }
        return d
    }

    static func desempacar(_ d: Data) -> AVAudioPCMBuffer? {
        let n = (d.count - 2) / 2
        guard n > 0, d.first == 1, let b = AVAudioPCMBuffer(pcmFormat: formato, frameCapacity: AVAudioFrameCount(n)) else { return nil }
        b.frameLength = AVAudioFrameCount(n)
        d.withUnsafeBytes { p in
            for i in 0..<n { b.floatChannelData![0][i] = Float(Int16(littleEndian: p.loadUnaligned(fromByteOffset: 2 + i * 2, as: Int16.self))) / 32768 }
        }
        return b
    }
}

// Lo que suena en los lentes: la voz de oficina técnica, los avisos hablados de Rito y los tonos
@MainActor
final class Parlante: NSObject, AVSpeechSynthesizerDelegate {
    private let motor = AVAudioEngine()
    private let nodo = AVAudioPlayerNode()
    private let voz = AVSpeechSynthesizer()
    private var alTerminar: (() -> Void)?
    private var enCola = 0
    private var turno = 0
    var alVaciarse: () -> Void = {} // terminó de sonar la voz de oficina

    override init() {
        super.init()
        voz.delegate = self
        motor.attach(nodo)
        motor.connect(nodo, to: motor.mainMixerNode, format: Pcm.formato)
    }

    func encender() {
        // .playback mantiene el audio de los lentes en calidad alta (A2DP) y deja libre su micrófono para el video
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
        arrancar()
    }

    func apagar() {
        callar()
        nodo.stop()
        motor.stop()
        enCola = 0
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    // El motor se detiene solo si cambian los parlantes, por ejemplo al ponerse o sacarse los lentes
    @discardableResult private func arrancar() -> Bool {
        if !motor.isRunning { enCola = 0; try? motor.start() }
        guard motor.isRunning else { return false }
        if !nodo.isPlaying { nodo.play() }
        return true
    }

    func reproducir(_ b: AVAudioPCMBuffer) {
        // Con más de un segundo acumulado se salta: es mejor perder una sílaba que conversar atrasados
        guard arrancar(), enCola < 12 else { return }
        enCola += 1
        nodo.scheduleBuffer(b, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.enCola > 0 else { return }
                self.enCola -= 1
                if self.enCola == 0 { self.alVaciarse() }
            }
        }
    }

    // Corta la voz de oficina que quedaba por sonar
    func vaciar() {
        enCola = 0
        nodo.stop()
    }

    func tono(_ hz: Double = 880) {
        guard arrancar(), let b = AVAudioPCMBuffer(pcmFormat: Pcm.formato, frameCapacity: 2400) else { return }
        b.frameLength = 2400
        for i in 0..<2400 {
            let t = Double(i) / 16000
            b.floatChannelData![0][i] = Float(sin(2 * .pi * hz * t) * 0.4 * min(1, Double(2400 - i) / 800))
        }
        nodo.scheduleBuffer(b)
    }

    func decir(_ texto: String, luego: (() -> Void)? = nil) {
        callar()
        alTerminar = luego
        let u = AVSpeechUtterance(string: texto)
        u.voice = AVSpeechSynthesisVoice(language: "es-CL") ?? AVSpeechSynthesisVoice(language: "es-MX") ?? AVSpeechSynthesisVoice(language: "es-US")
        voz.speak(u)
        // Si el iPhone corta el aviso (una llamada, otra app), igual hay que empezar a escuchar
        if luego != nil {
            let n = turno
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(2.5))
                if self?.turno == n { self?.siguiente() }
            }
        }
    }

    func callar() {
        turno += 1
        alTerminar = nil
        voz.stopSpeaking(at: .immediate)
    }

    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        Task { @MainActor in siguiente() }
    }

    private func siguiente() {
        let f = alTerminar
        alTerminar = nil
        f?()
    }
}

private final class UnaVez: @unchecked Sendable {
    private let llave = NSLock()
    private var hecho = false
    func hacer(_ f: () -> Void) {
        let va = llave.withLock { defer { hecho = true }; return !hecho }
        if va { f() }
    }
}

// Pasa a texto lo que dice el capataz al micrófono de los lentes, y guarda el audio para adjuntarlo.
// El dictado de iOS se puede cortar solo (pausas, un minuto, mala señal): se abre otro y se siguen juntando los textos
final class Dictado: @unchecked Sendable {
    let url = Captura.ruta("m4a")
    private let cola = DispatchQueue(label: "rito.lentes.dictado")
    private var reconocedor: SFSpeechRecognizer
    private let local: Bool
    private let parcial: @Sendable (String) -> Void
    private var pedido: SFSpeechAudioBufferRecognitionRequest?
    private var tarea: SFSpeechRecognitionTask?
    private var archivo: AVAudioFile?
    private var antes = "" // lo entendido en dictados anteriores
    private var texto = ""
    private var segundos = 0.0
    private var conVoz = 0.0
    private var fallas = 0
    private var cerrado = false
    private var listo: CheckedContinuation<Void, Never>?

    static func permiso() async -> Bool {
        await withCheckedContinuation { c in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) } }
    }

    init?(conInternet: Bool, parcial: @escaping @Sendable (String) -> Void) {
        guard let r = SFSpeechRecognizer(locale: Locale(identifier: "es-CL")) ?? SFSpeechRecognizer(locale: Locale(identifier: "es-MX")) else { return nil }
        // Sin internet, solo si este iPhone tiene descargado el dictado en español
        if !conInternet, !r.supportsOnDeviceRecognition { return nil }
        (reconocedor, local, self.parcial) = (r, !conInternet, parcial)
        archivo = try? AVAudioFile(forWriting: url, settings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 16000, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 32000,
        ])
        cola.async { self.abrir() }
    }

    private var todo: String { [antes, texto].filter { !$0.isEmpty }.joined(separator: " ") }

    private func abrir() {
        let p = SFSpeechAudioBufferRecognitionRequest()
        p.requiresOnDeviceRecognition = local
        p.shouldReportPartialResults = true
        p.addsPunctuation = true
        pedido = p
        tarea = reconocedor.recognitionTask(with: p) { [weak self] res, err in
            guard let self else { return }
            self.cola.async {
                guard self.pedido === p else { return }
                if let t = res?.bestTranscription.formattedString, !t.isEmpty {
                    // Después de una pausa larga iOS a veces parte el texto de cero: lo anterior no se puede perder
                    if self.texto.count > 12, t.count < self.texto.count / 2 { self.antes = self.todo }
                    self.texto = t
                    self.parcial(self.todo)
                }
                guard err != nil || res?.isFinal == true else { return }
                if let err { NSLog("Rito dictado: %@", err as NSError) }
                self.antes = self.todo
                self.texto = ""
                self.pedido = nil
                if self.cerrado { return self.avisar() }
                if err != nil { self.fallas += 1 }
                guard self.fallas < 4 else { return }
                // Si falló, un respiro y el español que sigue: a veces el que falta es el de ese país
                if err != nil, let r = SFSpeechRecognizer(locale: Locale(identifier: ["es-MX", "es-US", "es-CL"][self.fallas % 3])) { self.reconocedor = r }
                self.cola.asyncAfter(deadline: .now() + (err == nil ? 0 : 0.5)) { if !self.cerrado, self.pedido == nil { self.abrir() } }
            }
        }
    }

    func agregar(_ b: AVAudioPCMBuffer) {
        cola.async {
            guard !self.cerrado else { return }
            self.pedido?.append(b)
            // Aunque el dictado falle se sigue grabando: con ese audio se hace el segundo intento
            try? self.archivo?.write(from: b)
            let d = Double(b.frameLength) / b.format.sampleRate
            self.segundos += d
            if let x = b.floatChannelData?[0], b.frameLength > 0 {
                let e = (0..<Int(b.frameLength)).reduce(Float(0)) { $0 + x[$1 * b.stride] * x[$1 * b.stride] } / Float(b.frameLength)
                if e > 0.0001 { self.conVoz += d }
            }
        }
    }

    private func avisar() {
        listo?.resume()
        listo = nil
    }

    // Devuelve nil si no se oyó a nadie. Con texto vacío, hubo voz pero no se pudo transcribir
    func terminar() async -> Voz? {
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            cola.async {
                self.cerrado = true
                self.archivo = nil // cierra el archivo
                guard let p = self.pedido else { return c.resume() }
                self.listo = c
                p.endAudio()
                // El último resultado puede no llegar: se usa lo que ya se había entendido
                self.cola.asyncAfter(deadline: .now() + 3) { self.avisar() }
            }
        }
        let (vivo, s, voz, huboFallas) = cola.sync {
            pedido = nil
            tarea?.cancel()
            return (todo, segundos, conVoz, fallas > 0)
        }
        var dicho = vivo
        // Si el dictado falló en algún momento pudo faltar una parte: se vuelve a escuchar la grabación entera
        if s > 0.5, huboFallas || (dicho.isEmpty && voz > 0.5) {
            var entero = ""
            for idioma in ["es-CL", "es-MX", "es-US"] where entero.isEmpty { entero = await Self.transcribir(url, idioma, segundos: s) }
            if entero.count > dicho.count { dicho = entero }
        }
        if dicho.isEmpty, voz <= 0.5 { return nil }
        return Voz(texto: dicho, segundos: max(1, Int(s.rounded())), url: url)
    }

    private static func transcribir(_ url: URL, _ idioma: String, segundos: Double) async -> String {
        guard let r = SFSpeechRecognizer(locale: Locale(identifier: idioma)), r.isAvailable else { return "" }
        let pedido = SFSpeechURLRecognitionRequest(url: url)
        pedido.shouldReportPartialResults = false
        pedido.addsPunctuation = true
        let una = UnaVez()
        return await withCheckedContinuation { c in
            let t = r.recognitionTask(with: pedido) { res, err in
                if let err { NSLog("Rito dictado, segundo intento %@: %@", idioma, err as NSError) }
                if err != nil || res?.isFinal == true { una.hacer { c.resume(returning: res?.bestTranscription.formattedString ?? "") } }
            }
            DispatchQueue.global().asyncAfter(deadline: .now() + 5 + segundos / 5) { una.hacer { t.cancel(); c.resume(returning: "") } }
        }
    }
}
