import SwiftUI
import UIKit
import WebKit
import AVFoundation
import MWDATCore

@main
@MainActor
struct StarkCoachApp: App {
    @Environment(\.scenePhase) private var phase
    @StateObject private var feed = GlassesFeed()

    var body: some Scene {
        WindowGroup {
            CoachView(feed: feed)
                .onOpenURL { feed.receiveCallback($0) }
                .onChange(of: phase) { _, current in
                    if current == .background { feed.enteredBackground() }
                }
                .sheet(isPresented: $feed.showsCredits) {
                    CreditsView()
                }
                .alert(item: $feed.prompt) { prompt in
                    Alert(
                        title: Text(prompt.title),
                        message: Text(prompt.details),
                        primaryButton: .default(Text("Open Meta AI")) { feed.confirm(prompt) },
                        secondaryButton: .cancel { feed.stop("Camera off.") }
                    )
                }
        }
    }
}

private struct CreditsView: View {
    @Environment(\.dismiss) private var dismiss
    private let source: String = {
        guard let file = Bundle.main.url(forResource: "credits", withExtension: "txt", subdirectory: "Web"),
              let contents = try? String(contentsOf: file, encoding: .utf8) else {
            return "The bundled license file could not be loaded."
        }
        return contents
    }()

    var body: some View {
        NavigationStack {
            ScrollView {
                Text(verbatim: source)
                    .font(.system(.footnote, design: .monospaced))
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding()
            }
            .navigationTitle("Credits and licenses")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
    }
}

@MainActor
private struct CoachView: UIViewRepresentable {
    let feed: GlassesFeed

    func makeCoordinator() -> CoachBridge { CoachBridge(feed: feed) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.userContentController.add(context.coordinator, name: "coach")
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        feed.web = view
        context.coordinator.load(in: view)
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    static func dismantleUIView(_ view: WKWebView, coordinator: CoachBridge) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: "coach")
        view.navigationDelegate = nil
        coordinator.feed.stop("Camera off.")
        coordinator.feed.web = nil
    }
}

// Only the bundled page may ask for the camera or play a spoken hint.
@MainActor
private final class CoachBridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    let feed: GlassesFeed
    private let index = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web")

    init(feed: GlassesFeed) { self.feed = feed }

    func load(in web: WKWebView) {
        guard let index else {
            web.loadHTMLString("<p>Missing Web/index.html. Rebuild with the Web folder bundled.</p>", baseURL: nil)
            return
        }
        web.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
    }

    private func isCoach(_ url: URL?) -> Bool {
        guard let url, let index, url.isFileURL else { return false }
        return url.standardizedFileURL.path == index.standardizedFileURL.path
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        if isCoach(action.request.url) || (index == nil && action.request.url?.absoluteString == "about:blank") {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        if let target = action.request.url, target.isFileURL,
           let credits = Bundle.main.url(forResource: "credits", withExtension: "txt", subdirectory: "Web"),
           target.standardizedFileURL.path == credits.standardizedFileURL.path {
            feed.showsCredits = true
            return
        }
        if action.navigationType == .linkActivated,
           let url = action.request.url, url.scheme == "https" {
            UIApplication.shared.open(url)
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        feed.disableVoice()
        feed.stop("Camera off.")
        load(in: webView)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "coach", message.frameInfo.isMainFrame, isCoach(message.webView?.url) else { return }
        if let command = message.body as? String {
            switch command {
            case "start": feed.start()
            case "startPhone": feed.startPhone()
            case "stop": feed.stop("Camera off.")
            case "prepareVoice": feed.prepareVoice()
            case "enableVoice": feed.enableVoice()
            case "disableVoice": feed.disableVoice()
            default: break
            }
        } else if let payload = message.body as? [String: Any], let speech = payload["speak"] as? String {
            feed.speak(speech, volume: (payload["volume"] as? NSNumber)?.floatValue ?? 0.12)
        }
    }
}
