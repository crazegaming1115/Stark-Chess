import AVFoundation
import CoreGraphics
import CoreMedia
import CoreVideo
import CoreImage
import Foundation

/// A WKWebView that loads an app-bundle file may lack getUserMedia. Use the
/// back camera directly for the optional iPhone mode. All AVFoundation state
/// is confined to the serial capture queue, including frame callbacks.
final class PhonePreview: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, @unchecked Sendable {
    private let capture = DispatchQueue(label: "chess.stark.phone-preview", qos: .userInitiated)
    private let session = AVCaptureSession()
    private let output = AVCaptureVideoDataOutput()
    private let context = CIContext(options: [.cacheIntermediates: false])
    private let colorSpace = CGColorSpaceCreateDeviceRGB()
    private var lastFrame = -1.0
    private let onImage: @Sendable (String) -> Void
    private let onError: @Sendable (String) -> Void

    init(onImage: @escaping @Sendable (String) -> Void, onError: @escaping @Sendable (String) -> Void) {
        self.onImage = onImage
        self.onError = onError
        super.init()
    }

    func start() {
        capture.async { [self] in
            guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) else {
                onError("No rear camera is available.")
                return
            }
            do {
                let input = try AVCaptureDeviceInput(device: device)
                guard session.canAddInput(input) else {
                    onError("The rear camera is busy. Close other camera apps and retry.")
                    return
                }
                if session.canSetSessionPreset(.hd1280x720) { session.sessionPreset = .hd1280x720 }
                session.addInput(input)
                guard session.canAddOutput(output) else {
                    onError("This camera does not support board preview.")
                    return
                }
                output.alwaysDiscardsLateVideoFrames = true
                output.setSampleBufferDelegate(self, queue: capture)
                session.addOutput(output)
                if let connection = output.connection(with: .video), connection.isVideoRotationAngleSupported(90) {
                    connection.videoRotationAngle = 90
                }
                session.startRunning()
                if !session.isRunning { onError("Camera unavailable. Close other camera apps and retry.") }
            } catch {
                onError(error.localizedDescription)
            }
        }
    }

    func stop() {
        capture.async { [self] in
            output.setSampleBufferDelegate(nil, queue: nil)
            session.stopRunning()
        }
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
                       from connection: AVCaptureConnection) {
        let now = ProcessInfo.processInfo.systemUptime
        guard now >= lastFrame, let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        // Track the next target time, allowing for slight capture jitter.
        let interval = 1.0 / 15
        lastFrame = max(lastFrame + interval, now + interval * 0.5)
        autoreleasepool {
            let source = CIImage(cvPixelBuffer: pixelBuffer)
            let factor = min(1, 960 / max(source.extent.width, source.extent.height))
            let image = source.transformed(by: CGAffineTransform(scaleX: factor, y: factor))
            if let jpeg = context.jpegRepresentation(of: image, colorSpace: colorSpace, options: [:]) {
                onImage(jpeg.base64EncodedString())
            }
        }
    }
}
