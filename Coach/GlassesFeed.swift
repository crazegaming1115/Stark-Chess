import AVFoundation
import Combine
import Foundation
import UIKit
import WebKit
import MWDATCore
import MWDATCamera

/// Camera and speech for the bundled practice board. No microphone, disk recording,
/// background capture or server-side image processing is used by this bridge.
@MainActor
final class GlassesFeed: ObservableObject {
    enum Authorization: Int, Identifiable {
        case registration, camera
        var id: Int { rawValue }
        var title: String { self == .registration ? "Connect your glasses" : "Allow board capture" }
        var details: String {
            switch self {
            case .registration:
                return "Meta AI will ask you to connect Stark Chess. When you return, start the glasses camera again."
            case .camera:
                return "Allow camera access in Meta AI to analyze the board on this iPhone. The preview will start when you return. Only use it with everyone’s permission."
            }
        }
    }

    @Published var prompt: Authorization?
    @Published var showsCredits = false
    private var phone: PhonePreview?
    weak var web: WKWebView?
    private var kit: (any WearablesInterface)?
    private var configurationError: String?
    private let speech = AVSpeechSynthesizer()
    private var voiceRoute: String?
    private var voiceChanges: AnyCancellable?

    // Each attempt has its own identity. A late response from a stopped session
    // must never reopen the camera or post old frames into a new session.
    private var attempt: UUID?
    private var tokens = ListenerTokenBag()
    private var operation: Task<Void, Never>?
    private var deadline: Task<Void, Never>?
    private var selector: AutoDeviceSelector?
    private var session: DeviceSession?
    private var camera: MWDATCamera.Camera?
    private var askingMeta = false
    private var checkingPermission = false
    private var encoding = false
    private var receivedFrame = false
    private var failures = 0

    init() {
        speech.usesApplicationAudioSession = true
        voiceChanges = NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)
            .merge(with: NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification))
            .sink { [weak self] note in
                let interrupted = note.name == AVAudioSession.interruptionNotification
                Task { @MainActor in
                    guard let self, let route = self.voiceRoute else { return }
                    if interrupted || self.listeningDevice()?.uid != route {
                        self.disableVoice("Audio changed. Select your glasses again to hear moves.")
                    }
                }
            }
        do {
            try Wearables.configure()
            kit = Wearables.shared
        } catch {
            configurationError = error.localizedDescription
        }
    }

    func startPhone() {
        guard attempt == nil else { return }
        let id = UUID()
        attempt = id
        status("Opening the rear camera…", true)
        operation = Task { [weak self] in
            let granted = await AVCaptureDevice.requestAccess(for: .video)
            guard let self, self.attempt == id else { return }
            guard granted else {
                self.stop("Allow camera access for Stark Chess in iPhone Settings, then try again.")
                return
            }
            let phone = PhonePreview(onImage: { [weak self] jpeg in
                Task { @MainActor in
                    guard let self, self.attempt == id, !self.encoding else { return }
                    self.encoding = true
                    defer { if self.attempt == id { self.encoding = false } }
                    await self.deliver(jpeg, id: id)
                }
            }, onError: { [weak self] message in
                Task { @MainActor in
                    if self?.attempt == id { self?.stop(message) }
                }
            })
            self.phone = phone
            self.timeout(id, seconds: 15, reason: "No picture from the rear camera. Restart the camera.")
            phone.start()
        }
    }

    func start() {
        guard attempt == nil else { return }
        guard let kit else {
            status(configurationError ?? "Meta could not start. Check app signing and permissions.", false)
            return
        }
        let id = UUID()
        attempt = id
        switch kit.registrationState {
        case .registered:
            connect(kit, id: id)
        case .available:
            status("Connect to Meta AI to continue.", true)
            prompt = .registration
        case .registering:
            observeRegistration(kit, id: id)
        case .unavailable:
            stop("Check that Meta AI is installed and your glasses are paired, then try again.")
        @unknown default:
            stop("Check the connection in Meta AI, then try again.")
        }
    }

    func confirm(_ permission: Authorization) {
        guard let id = attempt, let kit else { return }
        askingMeta = true
        switch permission {
        case .registration:
            observeRegistration(kit, id: id)
            operation = Task { [weak self] in
                do {
                    try await kit.startRegistration()
                } catch {
                    guard self?.attempt == id else { return }
                    self?.stop(error.localizedDescription)
                }
            }
        case .camera:
            status("Allow camera access in Meta AI.", true)
            timeout(id, seconds: 120, reason: "Camera permission timed out. Try starting again.")
            operation = Task { [weak self] in
                do {
                    let result = try await kit.requestPermission(.camera)
                    guard let self, self.attempt == id else { return }
                    guard result == .granted else {
                        self.stop("Glasses camera access was declined. You can change access in Meta AI.")
                        return
                    }
                    // iOS can deliver the callback just before the scene is visible.
                    for _ in 0..<40 {
                        if UIApplication.shared.applicationState == .active { break }
                        try await Task.sleep(for: .milliseconds(100))
                    }
                    guard self.attempt == id else { return }
                    self.askingMeta = false
                    self.attachCamera(id)
                } catch {
                    guard self?.attempt == id else { return }
                    self?.stop(error.localizedDescription)
                }
            }
        }
    }

    private func observeRegistration(_ kit: any WearablesInterface, id: UUID) {
        askingMeta = true
        status("Finish connecting in Meta AI.", true)
        timeout(id, seconds: 120, reason: "Registration timed out. Open Meta AI and try again.")
        kit.addRegistrationStateListener { [weak self] state in
            Task { @MainActor in
                guard let self, self.attempt == id else { return }
                if state == .registered { self.stop("Glasses connected. Start the camera again.") }
                if state == .unavailable { self.stop("Registration is unavailable in Meta AI.") }
            }
        }.store(in: tokens)
    }

    func receiveCallback(_ url: URL) {
        guard url.scheme?.lowercased() == "starkcoach",
              URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?
                .contains(where: { $0.name == "metaWearablesAction" }) == true,
              let kit else { return }
        let id = attempt
        Task { [weak self] in
            do {
                _ = try await kit.handleUrl(url)
                guard let self, self.attempt == id, id != nil, self.askingMeta, self.session == nil else { return }
                if kit.registrationState == .registered { self.stop("Glasses connected. Start the camera again.") }
                if kit.registrationState == .available { self.stop("Connection cancelled. Start again when ready.") }
            } catch {
                guard let self, self.attempt == id, self.askingMeta else { return }
                self.stop(error.localizedDescription)
            }
        }
    }

    private func connect(_ kit: any WearablesInterface, id: UUID) {
        let selector = AutoDeviceSelector(wearables: kit)
        self.selector = selector
        status("Finding your glasses. Put them on and leave Bluetooth on.", true)
        #if STARK_BLUETOOTH
        timeout(id, seconds: 30, reason: "No response. Check that your glasses are connected in iPhone Bluetooth settings and Meta AI.")
        #else
        timeout(id, seconds: 30, reason: "No camera response. Check Bluetooth and Wi-Fi, then try again.")
        #endif
        operation = Task { [weak self] in
            do {
                for _ in 0..<60 {
                    if selector.activeDevice != nil { break }
                    try await Task.sleep(for: .milliseconds(200))
                }
                guard let self, self.attempt == id else { return }
                guard selector.activeDevice != nil else {
                    self.stop("No active glasses. Put them on and check the connection in Meta AI.")
                    return
                }
                let session = try kit.createSession(deviceSelector: selector)
                self.session = session
                session.statePublisher.listen { [weak self] state in
                    Task { @MainActor in self?.sessionChanged(state, id: id) }
                }.store(in: self.tokens)
                session.errorPublisher.listen { [weak self] error in
                    Task { @MainActor in
                        guard self?.attempt == id else { return }
                        self?.stop(error.localizedDescription)
                    }
                }.store(in: self.tokens)
                self.status("Connecting to your glasses…", true)
                try session.start()
            } catch {
                guard self?.attempt == id else { return }
                self?.stop(error.localizedDescription)
            }
        }
    }

    private func sessionChanged(_ state: DeviceSessionState, id: UUID) {
        guard attempt == id, let kit else { return }
        switch state {
        case .started:
            guard camera == nil, !checkingPermission else { return }
            checkingPermission = true
            operation = Task { [weak self] in
                do {
                    let grant = try await kit.checkPermissionStatus(.camera)
                    guard let self, self.attempt == id else { return }
                    if grant == .granted {
                        self.attachCamera(id)
                    } else {
                        self.deadline?.cancel()
                        self.prompt = .camera
                    }
                } catch {
                    guard self?.attempt == id else { return }
                    self?.stop(error.localizedDescription)
                }
            }
        case .stopped: stop("Glasses disconnected. Start again to reconnect.")
        case .paused: status("Glasses paused. Resume on your glasses or stop and restart.", true)
        default: break
        }
    }

    private func attachCamera(_ id: UUID) {
        guard attempt == id, camera == nil else { return }
        guard UIApplication.shared.applicationState == .active,
              let session, session.state == .started else {
            stop("Session ended. Start again when the app is open.")
            return
        }
        // Keep the live preview independent from the slower board scans.
        // DAT picks the transport from the target's Info.plist.
        #if STARK_BLUETOOTH
        let config = StreamConfiguration(videoCodec: .raw, resolution: .medium, frameRate: 15)
        #else
        let config = StreamConfiguration(videoCodec: .raw, resolution: .high, frameRate: 15)
        #endif
        do {
            guard let deviceCamera = try session.addCamera(config: config) else {
                stop("The camera is busy. Close other camera apps and try again.")
                return
            }
            camera = deviceCamera
            let stream = deviceCamera.stream
            stream.statePublisher.listen { [weak self] state in
                Task { @MainActor in
                    guard let self, self.attempt == id else { return }
                    switch state {
                    case .paused: self.status("Camera paused. Resume on your glasses.", true)
                    case .streaming: self.status("Glasses camera connected.", true)
                    case .stopped:
                        if self.camera?.stream.state == .stopped {
                            self.stop("The glasses camera stopped. Start again to reconnect.")
                        }
                    default: break
                    }
                }
            }.store(in: tokens)
            stream.errorPublisher.listen { [weak self] error in
                Task { @MainActor in
                    guard self?.attempt == id else { return }
                    self?.stop(error.localizedDescription)
                }
            }.store(in: tokens)
            stream.videoFramePublisher.listen { [weak self] frame in
                let arrived = ProcessInfo.processInfo.systemUptime
                Task { @MainActor in
                    guard ProcessInfo.processInfo.systemUptime - arrived < 0.2 else { return }
                    await self?.send(frame, id: id)
                }
            }.store(in: tokens)
            #if STARK_BLUETOOTH
            status("Opening the glasses camera over Bluetooth. Keep your iPhone nearby.", true)
            timeout(id, seconds: 55, reason: "No Bluetooth video. Reconnect your glasses in iPhone Settings and try again, or use the phone camera.")
            #else
            status("Joining the glasses network. Allow Local Network and Wi-Fi if asked.", true)
            timeout(id, seconds: 55, reason: "No video. Allow Local Network, join the glasses’ Wi-Fi and retry.")
            #endif
            stream.start()
        } catch {
            stop(error.localizedDescription)
        }
    }

    // Only one encoder/WebKit call may be in flight. Drop late frames instead
    // of replaying a stale board after the phone has been under load.
    private func send(_ frame: VideoFrame, id: UUID) async {
        guard attempt == id, !encoding, UIApplication.shared.applicationState == .active else { return }
        encoding = true
        defer { if attempt == id { encoding = false } }
        let jpeg = await Task.detached(priority: .userInitiated) {
            autoreleasepool {
                frame.makeUIImage()?.jpegData(compressionQuality: 0.82)?.base64EncodedString()
            }
        }.value
        guard attempt == id, UIApplication.shared.applicationState == .active else { return }
        guard let jpeg else {
            failures += 1
            if failures >= 6 { stop("Video could not be decoded. Restart the glasses and try again.") }
            return
        }
        failures = 0
        await deliver(jpeg, id: id)
    }

    private func deliver(_ jpeg: String, id: UUID) async {
        guard attempt == id, let web, UIApplication.shared.applicationState == .active else { return }
        do {
            // Await the page's decode as well as the native conversion. Busy
            // sessions drop incoming frames, so a slow phone never builds a queue.
            _ = try await web.callAsyncJavaScript("return await window.starkFrame(image);",
                arguments: ["image": "data:image/jpeg;base64," + jpeg], in: nil, contentWorld: .page)
            guard attempt == id else { return }
            if !receivedFrame {
                receivedFrame = true
                if phone != nil { status("iPhone camera connected.", true) }
                UIApplication.shared.isIdleTimerDisabled = true
            }
            timeout(id, seconds: 30, reason: "The video feed paused. Start the camera again to resume.")
        } catch {
            if attempt == id { stop("Could not show the video. Restart the camera.") }
        }
    }

    private func timeout(_ id: UUID, seconds: Int, reason: String) {
        deadline?.cancel()
        deadline = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(seconds)) } catch { return }
            guard self?.attempt == id else { return }
            self?.stop(reason)
        }
    }

    func enteredBackground() {
        speech.stopSpeaking(at: .immediate)
        // Preserve only a camera-less handoff to the Meta AI app.
        if attempt != nil && !(askingMeta && camera == nil) { stop("Camera off. Start again to resume.") }
    }

    func stop(_ message: String) {
        attempt = nil
        operation?.cancel()
        operation = nil
        deadline?.cancel()
        deadline = nil
        prompt = nil
        askingMeta = false
        checkingPermission = false
        receivedFrame = false
        failures = 0
        encoding = false
        tokens.clear()
        tokens = ListenerTokenBag()
        // A terminal session stop cascades to the camera and stream.
        phone?.stop()
        phone = nil
        session?.stop()
        session = nil
        camera = nil
        selector = nil
        UIApplication.shared.isIdleTimerDisabled = false
        speech.stopSpeaking(at: .immediate)
        status(message, false)
    }

    private func status(_ message: String, _ running: Bool) {
        web?.callAsyncJavaScript("window.starkStatus?.(text, running);",
            arguments: ["text": message, "running": running], in: nil, in: .page,
            completionHandler: nil)
    }

    private func listeningDevice() -> AVAudioSessionPortDescription? {
        let outputs = AVAudioSession.sharedInstance().currentRoute.outputs
        guard outputs.count == 1, let output = outputs.first else { return nil }
        switch output.portType {
        case .headphones, .bluetoothA2DP, .bluetoothLE: return output
        default: return nil
        }
    }

    private func voiceStatus(_ state: String, _ message: String) {
        web?.callAsyncJavaScript("window.starkOutput?.(state, message);",
            arguments: ["state": state, "message": message], in: nil, in: .page,
            completionHandler: nil)
    }

    // The phone never chooses a new device on the user's behalf. Keep the
    // selected port only in memory and ask again when the route changes.
    private var proposedRoute: String?

    func prepareVoice() {
        guard UIApplication.shared.applicationState == .active else { return }
        speech.stopSpeaking(at: .immediate)
        voiceRoute = nil
        proposedRoute = nil
        let audio = AVAudioSession.sharedInstance()
        do {
            try audio.setCategory(.playback, mode: .spokenAudio, options: [.mixWithOthers])
            try audio.setActive(true)
        } catch {
            disableVoice("Could not start audio. Check the output in Control Center.")
            return
        }
        guard let output = listeningDevice() else {
            disableVoice("Choose your glasses or headphones in Control Center, then tap Voice again.")
            return
        }
        proposedRoute = output.uid
        voiceStatus("choose", output.portName)
    }

    func enableVoice() {
        guard let proposedRoute, let output = listeningDevice(), output.uid == proposedRoute,
              UIApplication.shared.applicationState == .active else {
            disableVoice("Audio changed. Select your glasses again.")
            return
        }
        voiceRoute = proposedRoute
        self.proposedRoute = nil
        voiceStatus("ready", output.portName)
    }

    func disableVoice(_ reason: String = "") {
        voiceRoute = nil
        proposedRoute = nil
        speech.stopSpeaking(at: .immediate)
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        voiceStatus("off", reason)
    }

    func speak(_ text: String, volume: Float) {
        speech.stopSpeaking(at: .immediate)
        guard !text.isEmpty, UIApplication.shared.applicationState == .active else { return }
        guard let route = voiceRoute, listeningDevice()?.uid == route else {
            disableVoice("Voice paused. Select your glasses again.")
            return
        }
        let phrase = AVSpeechUtterance(string: String(text.prefix(90)))
        phrase.voice = AVSpeechSynthesisVoice(language: "en-US")
        phrase.rate = 0.45
        phrase.volume = min(0.5, max(0, volume))
        speech.speak(phrase)
    }
}
