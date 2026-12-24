// Lo que se hace con el video de los lentes: grabarlo, dejar fotos para el chat y mandarlo en vivo a oficina técnica
import AVFoundation
import UIKit

// Quién usa los lentes. Lo entrega la web al abrir la pantalla: es el capataz elegido en "Reportas como"
struct DatosLentes {
    var base = URL(string: "https://rito.syntaxis.cl")!
    var sala = "obra-demo"
    var capataz = "" // cuadrilla y turno, por ejemplo C4-D
    var nombre = ""
    var tareas = "" // para leérselas al oído; la web las manda sin montos

    // Identifica a este teléfono, para que otro no pueda transmitir en su lugar ni sacarlo de la lista
    static let quien: String = {
        if let q = UserDefaults.standard.string(forKey: "lentes-telefono") { return q }
        let q = UUID().uuidString
        UserDefaults.standard.set(q, forKey: "lentes-telefono")
        return q
    }()

    // Oficina técnica ve en su lista a los capataces con lentes. Sin señal no importa: se repite cada vez que se abre
    func enrolar(_ si: Bool) async {
        guard !capataz.isEmpty else { return }
        var r = URLRequest(url: base.appendingPathComponent("api/lentes"))
        r.httpMethod = "POST"
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.httpBody = try? JSONSerialization.data(withJSONObject: ["sala": sala, "capataz": capataz, "quien": Self.quien, "enrolado": si])
        _ = try? await URLSession.shared.data(for: r)
    }
}

// Lo que contó hablando
struct Voz {
    let texto: String
    let segundos: Int
    let url: URL
}

struct Captura: Identifiable {
    let id = UUID()
    let url: URL
    let mini: UIImage
    let video: Bool
    var tipo: String { video ? "video/mp4" : "image/jpeg" }

    static func ruta(_ ext: String) -> URL {
        let hora = Date().formatted(.verbatim("\(hour: .twoDigits(clock: .twentyFourHour, hourCycle: .zeroBased))\(minute: .twoDigits)\(second: .twoDigits)", timeZone: .current, calendar: .current))
        return carpeta.appendingPathComponent("lentes-\(hora)-\(UUID().uuidString.prefix(4)).\(ext)")
    }

    // Quedan en el teléfono hasta que el chat confirma que las recibió, aunque iOS cierre la app
    private static let carpeta: URL = {
        var dir = URL.applicationSupportDirectory.appendingPathComponent("lentes", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var v = URLResourceValues()
        v.isExcludedFromBackup = true
        try? dir.setResourceValues(v)
        return dir
    }()

    static func pendientes() -> [Captura] {
        let fs = ((try? FileManager.default.contentsOfDirectory(at: carpeta, includingPropertiesForKeys: nil)) ?? []).sorted { $0.lastPathComponent < $1.lastPathComponent }
        return fs.compactMap { u in
            var mini: UIImage?
            if u.pathExtension == "jpg" { mini = UIImage(contentsOfFile: u.path)?.preparingThumbnail(of: CGSize(width: 200, height: 260)) }
            if u.pathExtension == "mp4", let cg = try? AVAssetImageGenerator(asset: AVURLAsset(url: u)).copyCGImage(at: .zero, actualTime: nil) { mini = UIImage(cgImage: cg) }
            // Un video o un audio a medio grabar no se puede abrir
            guard let mini else { try? FileManager.default.removeItem(at: u); return nil }
            return Captura(url: u, mini: mini, video: u.pathExtension == "mp4")
        }
    }
}

// Escribe los cuadros en un MP4 (H.264), que el chat sabe abrir. Todo pasa por su cola
final class Grabadora: @unchecked Sendable {
    static let maximo = 30 // segundos: el chat usa solo algunos cuadros del video
    private let cola = DispatchQueue(label: "rito.lentes.grabar")
    private var escritor: AVAssetWriter?
    private var entrada: AVAssetWriterInput?
    private var puente: AVAssetWriterInputPixelBufferAdaptor?
    private var inicio: CMTime?
    private var primero: UIImage?
    private var activa = false

    func empezar() { cola.async { self.activa = true } }

    func cuadro(_ img: UIImage) {
        let t = CMClockGetTime(CMClockGetHostTimeClock())
        cola.async {
            guard self.activa, let cg = img.cgImage else { return }
            if self.escritor == nil { self.abrir(cg, img) }
            guard let escritor = self.escritor, escritor.status == .writing, let entrada = self.entrada,
                  entrada.isReadyForMoreMediaData, let puente = self.puente, let pool = puente.pixelBufferPool else { return }
            var pb: CVPixelBuffer?
            CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb)
            guard let pb else { return }
            CVPixelBufferLockBaseAddress(pb, [])
            defer { CVPixelBufferUnlockBaseAddress(pb, []) }
            let w = CVPixelBufferGetWidth(pb), h = CVPixelBufferGetHeight(pb)
            guard let ctx = CGContext(data: CVPixelBufferGetBaseAddress(pb), width: w, height: h, bitsPerComponent: 8,
                                      bytesPerRow: CVPixelBufferGetBytesPerRow(pb), space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
            else { return }
            // Si baja la señal el kit achica la imagen a medio video: se estira al tamaño con que empezó
            ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
            puente.append(pb, withPresentationTime: CMTimeSubtract(t, self.inicio ?? t))
        }
    }

    private func abrir(_ cg: CGImage, _ img: UIImage) {
        guard let e = try? AVAssetWriter(outputURL: Captura.ruta("mp4"), fileType: .mp4) else { return }
        let w = cg.width & ~1, h = cg.height & ~1
        let i = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: w, AVVideoHeightKey: h,
            AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 2_000_000],
        ])
        i.expectsMediaDataInRealTime = true
        let p = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: i, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: w, kCVPixelBufferHeightKey as String: h,
        ])
        e.add(i)
        guard e.startWriting() else { return }
        e.startSession(atSourceTime: .zero)
        (escritor, entrada, puente, primero) = (e, i, p, img)
        inicio = CMClockGetTime(CMClockGetHostTimeClock())
    }

    func terminar() async -> Captura? {
        await withCheckedContinuation { listo in
            cola.async {
                self.activa = false
                guard let e = self.escritor, e.status == .writing, let img = self.primero else {
                    self.escritor = nil
                    return listo.resume(returning: nil)
                }
                self.entrada?.markAsFinished()
                (self.escritor, self.entrada, self.puente, self.primero, self.inicio) = (nil, nil, nil, nil, nil)
                nonisolated(unsafe) let fin = e
                e.finishWriting {
                    listo.resume(returning: fin.status == .completed ? Captura(url: fin.outputURL, mini: img, video: true) : nil)
                }
            }
        }
    }
}

// Manda cuadros JPEG por WebSocket (cloudflare/en-vivo.js). Solo gasta datos cuando alguien está mirando
final class Transmision: NSObject, @unchecked Sendable {
    private let datos: DatosLentes
    private let avisar: @Sendable (Int?) -> Void // cuántos miran; nil sin conexión
    private let alHablar: @Sendable (Data) -> Void // voz de oficina técnica
    private let alOcupado: @Sendable () -> Void // otro teléfono ya transmite como este capataz
    private var espera = 2.0
    private var audiosEnVuelo = 0
    private let cola = DispatchQueue(label: "rito.lentes.transmitir")
    private var socket: URLSessionWebSocketTask?
    private var viendo = 0
    private var mandando = false
    private var ultimo = Date.distantPast
    private var activa = true

    init(datos: DatosLentes, avisar: @escaping @Sendable (Int?) -> Void, alHablar: @escaping @Sendable (Data) -> Void, alOcupado: @escaping @Sendable () -> Void) {
        self.datos = datos
        self.avisar = avisar
        self.alHablar = alHablar
        self.alOcupado = alOcupado
        super.init()
        cola.async { self.conectar() }
    }

    private func conectar() {
        guard activa, var c = URLComponents(url: datos.base.appendingPathComponent("api/lentes"), resolvingAgainstBaseURL: false) else { return }
        c.scheme = c.scheme == "http" ? "ws" : "wss"
        c.queryItems = [.init(name: "rol", value: "emite"), .init(name: "sala", value: datos.sala), .init(name: "capataz", value: datos.capataz), .init(name: "quien", value: DatosLentes.quien)]
        let s = URLSession.shared.webSocketTask(with: c.url!)
        socket = s
        mandando = false
        audiosEnVuelo = 0
        s.resume()
        recibir(s)
        latir(s)
    }

    private func recibir(_ s: URLSessionWebSocketTask) {
        s.receive { [weak self] r in
            guard let self else { return }
            self.cola.async {
                guard self.socket === s else { return }
                switch r {
                case .success(let m):
                    if case .string(let t) = m, t.hasPrefix("viendo:"), let n = Int(t.dropFirst(7)) {
                        self.viendo = n
                        self.espera = 2
                        self.avisar(n)
                    }
                    if case .data(let d) = m, d.first == 1 { self.alHablar(d) }
                    self.recibir(s)
                case .failure: self.caida(s)
                }
            }
        }
    }

    private func latir(_ s: URLSessionWebSocketTask) {
        cola.asyncAfter(deadline: .now() + 15) { [weak self] in
            guard let self, self.socket === s else { return }
            s.sendPing { e in if e != nil { self.cola.async { self.caida(s) } } }
            self.latir(s)
        }
    }

    // Sin señal reintenta solo; oficina técnica vuelve a ver a este capataz en su lista
    private func caida(_ s: URLSessionWebSocketTask) {
        guard socket === s else { return }
        let ocupado = s.closeCode.rawValue == 4409
        s.cancel()
        socket = nil
        viendo = 0
        guard activa else { return }
        if ocupado {
            activa = false
            alOcupado()
            return
        }
        avisar(nil)
        cola.asyncAfter(deadline: .now() + espera) { [weak self] in self?.conectar() }
        espera = min(espera * 2, 30)
    }

    func cuadro(_ img: UIImage) {
        cola.async {
            guard self.activa, self.viendo > 0, !self.mandando, let s = self.socket,
                  Date().timeIntervalSince(self.ultimo) > 0.12, let jpg = img.jpegData(compressionQuality: 0.4) else { return }
            self.mandando = true
            self.ultimo = Date()
            s.send(.data(jpg)) { e in
                self.cola.async {
                    guard self.socket === s else { return }
                    self.mandando = false
                    if e != nil { self.caida(s) }
                }
            }
        }
    }

    // Sin nadie mirando no sale nada. Con la red atascada se saltan trozos, para no conversar atrasados
    func audio(_ d: Data) {
        cola.async {
            guard self.activa, self.viendo > 0, self.audiosEnVuelo < 10, let s = self.socket else { return }
            self.audiosEnVuelo += 1
            s.send(.data(d)) { e in
                self.cola.async {
                    self.audiosEnVuelo = max(0, self.audiosEnVuelo - 1)
                    if e != nil { self.caida(s) }
                }
            }
        }
    }

    // Le avisa a oficina que por ahora no la puede escuchar
    func reportando(_ si: Bool) { cola.async { self.socket?.send(.string(si ? "reporte:1" : "reporte:0")) { _ in } } }

    func terminar() {
        cola.async {
            self.activa = false
            self.socket?.cancel(with: .normalClosure, reason: nil)
            self.socket = nil
        }
    }
}
