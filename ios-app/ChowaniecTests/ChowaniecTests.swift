import WebKit
import XCTest
@testable import Chowaniec

final class ChowaniecTests: XCTestCase {
    func testWhereLinksOpen() {
        func go(_ link: String, main: Bool = true) -> Site.Destination { Site.destination(for: URL(string: link)!, isMainFrame: main) }
        XCTAssertEqual(go("https://chowaniec.net/group/?room=vacation"), .page)
        XCTAssertEqual(go("https://maps.apple.com/?q=hotel"), .outside)
        XCTAssertEqual(go("https://chowaniec.net.example.com/"), .outside)
        XCTAssertEqual(go("http://chowaniec.net/"), .outside)
        XCTAssertEqual(go("tel:911"), .outside)
        XCTAssertEqual(go("https://chowaniec.daily.co/room", main: false), .embedded)
    }

    func testOnlyOurPagesGetTheCamera() {
        XCTAssertTrue(Site.mayUseCamera(host: "chowaniec.net"))
        XCTAssertTrue(Site.mayUseCamera(host: "chowaniec.daily.co"))
        XCTAssertFalse(Site.mayUseCamera(host: "example.com"))
    }

    /// Opens the real site (signed out) and checks that saved offline copies work inside the app.
    @MainActor
    func testSiteOpensAndSavesItselfForOffline() async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let portal = try XCTUnwrap(scene.windows.first?.rootViewController as? PortalViewController)
        let web = portal.webView

        try await wait("the site to open", 60) { web.url?.host == "chowaniec.net" && !web.isLoading }
        let standalone = try await web.evaluateJavaScript("navigator.standalone === true && window.ChowaniecApp.platform === 'ios'") as? Bool
        XCTAssertEqual(standalone, true)
        let faceID = try await web.evaluateJavaScript("typeof window.PublicKeyCredential") as? String
        XCTAssertEqual(faceID, "undefined")

        try await wait("the offline helper", 90) {
            (try? await web.callAsyncJavaScript("""
                if (!navigator.serviceWorker) return false;
                const names = await caches.keys();
                return !!navigator.serviceWorker.controller && names.some((n) => n.startsWith('chowaniec-shell-'));
                """, contentWorld: .page) as? Bool) == true
        }
    }

    @MainActor
    private func wait(_ what: String, _ seconds: Double, until ready: () async -> Bool) async throws {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if await ready() { return }
            try await Task.sleep(nanoseconds: 500_000_000)
        }
        XCTFail("Waited \(Int(seconds)) seconds for \(what)")
    }
}
