import UIKit
import WebKit

/// Which addresses belong to Chowaniec, and how its pages are set up inside the app.
enum Site {
    static let home = URL(string: "https://chowaniec.net/")!
    /// Also listed under WKAppBoundDomains in Info.plist, which is what makes the saved offline copies work.
    static let hosts: Set<String> = ["chowaniec.net", "www.chowaniec.net"]

    enum Destination { case page, embedded, outside }

    static func isOurs(_ url: URL) -> Bool {
        url.scheme == "https" && hosts.contains(url.host?.lowercased() ?? "")
    }

    /// Our own pages stay in the app, frames inside them (the video call) load as usual, everything else opens outside.
    static func destination(for url: URL, isMainFrame: Bool) -> Destination {
        if ["about", "blob", "data"].contains(url.scheme ?? "") { return .page }
        if !isMainFrame, url.scheme == "https" { return .embedded }
        return isOurs(url) ? .page : .outside
    }

    /// Camera and microphone: only for Chowaniec and its video calls.
    static func mayUseCamera(host: String) -> Bool {
        let host = host.lowercased()
        return hosts.contains(host) || host == "chowaniec.daily.co"
    }

    /// Runs before each page. The site already has an "opened from the home screen" mode, and the app uses it.
    static let startScript = """
    (() => {
      window.ChowaniecApp = { platform: 'ios', version: '\(version)' };
      Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true });
      // Face ID sign-in needs the app to be linked to the website, which needs the Apple developer account.
      // Until then the site must not offer it here.
      try { Object.defineProperty(window, 'PublicKeyCredential', { value: undefined, configurable: true }); } catch (e) {}
    })();
    """

    static var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
    }

    @MainActor
    static func configuration() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.limitsNavigationsToAppBoundDomains = true
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // Pages and the call service look for Safari's name to know what the phone can do.
        config.applicationNameForUserAgent = "Version/\(UIDevice.current.systemVersion) Mobile/15E148 Safari/604.1 ChowaniecApp/\(version)"
        config.userContentController.addUserScript(
            WKUserScript(source: startScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        return config
    }
}
