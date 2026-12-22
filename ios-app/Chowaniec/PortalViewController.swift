import Network
import SafariServices
import UIKit
import WebKit

/// Shows the Chowaniec site full screen, and handles what a web page can't do by itself inside an app:
/// permission questions, pop-up messages, saving files, outside links and a missing connection.
final class PortalViewController: UIViewController {
    let webView: WKWebView
    private let isPopup: Bool
    private let offlineView = OfflineView()
    private let network = NWPathMonitor()
    private var backgroundWatch: NSKeyValueObservation?
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var lightBackground = true

    /// The main screen.
    init() {
        webView = WKWebView(frame: .zero, configuration: Site.configuration())
        isPopup = false
        super.init(nibName: nil, bundle: nil)
    }

    /// A Chowaniec page that asked for its own window (a note opened during a call). WebKit supplies the setup.
    private init(popup configuration: WKWebViewConfiguration) {
        webView = WKWebView(frame: .zero, configuration: configuration)
        isPopup = true
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("Not used") }
    deinit { network.cancel() }

    override var preferredStatusBarStyle: UIStatusBarStyle { lightBackground ? .darkContent : .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "LaunchBackground")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.contentInsetAdjustmentBehavior = .never   // the pages leave room for the notch themselves
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif
        fill(with: webView)
        fill(with: offlineView)
        offlineView.isHidden = true
        offlineView.onRetry = { [weak self] in self?.loadAgain() }

        // Clock and battery: dark on light pages, light on dark ones.
        backgroundWatch = webView.observe(\.underPageBackgroundColor, options: [.new]) { [weak self] web, _ in
            MainActor.assumeIsolated { self?.matchStatusBar(to: web.underPageBackgroundColor) }
        }

        guard !isPopup else { return }
        network.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            Task { @MainActor in if self?.offlineView.isHidden == false { self?.loadAgain() } }
        }
        network.start(queue: .main)
        webView.load(URLRequest(url: Site.home))
    }

    private func fill(with child: UIView) {
        child.frame = view.bounds
        child.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(child)
    }

    private func matchStatusBar(to color: UIColor?) {
        var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
        guard let color, color.getRed(&red, green: &green, blue: &blue, alpha: &alpha), alpha > 0.5 else { return }
        lightBackground = 0.299 * red + 0.587 * green + 0.114 * blue > 0.5
        setNeedsStatusBarAppearanceUpdate()
    }

    private func loadAgain() {
        offlineView.isHidden = true
        webView.load(URLRequest(url: webView.url ?? Site.home))
    }

    private func openOutside(_ url: URL) {
        if url.scheme == "https" || url.scheme == "http" {
            topmost.present(SFSafariViewController(url: url), animated: true)
        } else if ["tel", "sms", "mailto", "facetime", "facetime-audio", "maps"].contains(url.scheme ?? "") {
            UIApplication.shared.open(url)
        }
    }

    /// The screen on top, so a message is never put behind something that is already open.
    private var topmost: UIViewController {
        var top: UIViewController = self
        while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
        return top
    }
}

// MARK: - Moving between pages

extension PortalViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        guard let frame = action.targetFrame else { return decisionHandler(.allow) }   // a new window: see createWebViewWith
        switch Site.destination(for: url, isMainFrame: frame.isMainFrame) {
        case .page, .embedded: decisionHandler(.allow)
        case .outside:
            decisionHandler(.cancel)
            openOutside(url)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // Tapping a second link cancels the first; that isn't a problem to show.
        let error = error as NSError
        guard error.domain == NSURLErrorDomain, error.code != NSURLErrorCancelled else { return }
        offlineView.isHidden = false
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { offlineView.isHidden = true }

    /// iOS closes a page to free memory while the app is in the background: bring it back instead of a white screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loadAgain() }
}

// MARK: - Permissions, messages and new windows

extension PortalViewController: WKUIDelegate {
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        // iOS still asks the person once for the whole app.
        decisionHandler(Site.mayUseCamera(host: origin.host) ? .grant : .deny)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        guard Site.destination(for: url, isMainFrame: true) == .page else {
            openOutside(url)
            return nil
        }
        // Opened on top, so a call underneath keeps going.
        let popup = PortalViewController(popup: configuration)
        popup.navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak popup] _ in popup?.dismiss(animated: true) })
        topmost.present(UINavigationController(rootViewController: popup), animated: true)
        return popup.webView
    }

    func webViewDidClose(_ webView: WKWebView) { if isPopup { dismiss(animated: true) } }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        topmost.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        topmost.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in completionHandler(alert?.textFields?.first?.text) })
        topmost.present(alert, animated: true)
    }
}

// MARK: - Saving files

extension PortalViewController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(suggestedFilename)
        downloads[ObjectIdentifier(download)] = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        // The share sheet: Save Image, Save to Files, AirDrop, Messages.
        let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        share.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 80, width: 1, height: 1)
        topmost.present(share, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file = downloads.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
        }
        let alert = UIAlertController(title: "Couldn’t save the file", message: "Check your connection and try again.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        topmost.present(alert, animated: true)
    }
}
