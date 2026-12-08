import UIKit
import WebKit
import VisionKit
import PhotosUI
import UniformTypeIdentifiers
import UserNotifications

/// Affiche l'interface (www/index.html) et lui donne accès aux fonctions de l'iPhone.
final class HostController: UIViewController {
    typealias Reply = @MainActor @Sendable (Any?, String?) -> Void

    private var web: WKWebView!
    private var pending: Reply?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "app")
        web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.isOpaque = false
        web.backgroundColor = .systemBackground
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.navigationDelegate = self
        view.addSubview(web)
        loadPage()
    }

    private func loadPage() {
        guard let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "www") else { return }
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    }

    /// Répond une seule fois à l'écran en attente (scanner, photos, fichier).
    private func finish(_ value: Any?, _ error: String? = nil) {
        let r = pending
        pending = nil
        r?(value ?? NSNull(), error)
    }

    private func wait(_ reply: @escaping Reply) -> Bool {
        if pending != nil || presentedViewController != nil {
            reply(nil, "occupe")
            return false
        }
        pending = reply
        return true
    }

    /// Lit des groupes de photos en arrière-plan. Un groupe = un ticket.
    private func read(_ tickets: [[UIImage]]) {
        DispatchQueue.global(qos: .userInitiated).async {
            let out: [[[String: Any]]] = tickets.map { pages in
                pages.map { image in autoreleasepool { Reader.page(image) } }
            }
            DispatchQueue.main.async { self.finish(out) }
        }
    }

    private func callClaude(_ body: String, _ reply: @escaping Reply) {
        guard let key = KeyStore.get(), let url = URL(string: "https://api.anthropic.com/v1/messages") else {
            reply(nil, "cle")
            return
        }
        var request = URLRequest(url: url, timeoutInterval: 120)
        request.httpMethod = "POST"
        request.httpBody = Data(body.utf8)
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.setValue("2023-06-01", forHTTPHeaderField: "anthropic-version")
        request.setValue(key, forHTTPHeaderField: "x-api-key")
        URLSession.shared.dataTask(with: request) { data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            let failed = error != nil
            DispatchQueue.main.async {
                if failed { reply(nil, "reseau") } else { reply(["status": status, "body": text], nil) }
            }
        }.resume()
    }

    /// Rappel local le 1er de chaque mois à 9 h.
    private func setReminder(_ on: Bool, _ reply: @escaping Reply) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["rapport"])
        guard on else {
            reply(false, nil)
            return
        }
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            guard granted else {
                DispatchQueue.main.async { reply(false, nil) }
                return
            }
            let content = UNMutableNotificationContent()
            content.title = "Ton rapport du mois est prêt"
            content.body = "Ouvre Mes dépenses pour comparer avec le mois d'avant."
            content.sound = .default
            let trigger = UNCalendarNotificationTrigger(dateMatching: DateComponents(day: 1, hour: 9), repeats: true)
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "rapport", content: content, trigger: trigger)) { error in
                let ok = error == nil
                DispatchQueue.main.async { reply(ok, nil) }
            }
        }
    }

    private func share(_ items: [Any], _ reply: @escaping Reply) {
        guard presentedViewController == nil else {
            reply(nil, "occupe")
            return
        }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        present(sheet, animated: true)
        reply(true, nil)
    }
}

extension HostController: WKScriptMessageHandlerWithReply {
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard let m = message.body as? [String: Any], let op = m["op"] as? String else {
            replyHandler(nil, "message")
            return
        }
        let data = m["data"] as? String ?? ""
        switch op {
        case "load":
            do {
                if let text = try Store.load() { replyHandler(text, nil) } else { replyHandler(NSNull(), nil) }
            } catch { replyHandler(nil, "lecture") }
        case "save":
            do {
                try Store.save(data)
                replyHandler(true, nil)
            } catch { replyHandler(nil, "ecriture") }
        case "hasKey":
            replyHandler(KeyStore.get() != nil, nil)
        case "setKey":
            replyHandler(KeyStore.set(data), nil)
        case "claude":
            callClaude(data, replyHandler)
        case "reminder":
            setReminder(m["on"] as? Bool ?? false, replyHandler)
        case "shareText":
            share([data], replyHandler)
        case "shareFile":
            let name = (m["name"] as? String ?? "export.txt").replacingOccurrences(of: "/", with: "-")
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            do {
                try Data(data.utf8).write(to: url, options: .atomic)
                share([url], replyHandler)
            } catch { replyHandler(nil, "ecriture") }
        case "scan":
            guard VNDocumentCameraViewController.isSupported else {
                replyHandler(nil, "camera")
                return
            }
            guard wait(replyHandler) else { return }
            let camera = VNDocumentCameraViewController()
            camera.delegate = self
            present(camera, animated: true)
        case "photos":
            guard wait(replyHandler) else { return }
            var config = PHPickerConfiguration()
            config.filter = .images
            config.selectionLimit = 5
            let picker = PHPickerViewController(configuration: config)
            picker.delegate = self
            picker.isModalInPresentation = true
            present(picker, animated: true)
        case "import":
            guard wait(replyHandler) else { return }
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.json], asCopy: true)
            picker.delegate = self
            picker.isModalInPresentation = true
            present(picker, animated: true)
        default:
            replyHandler(nil, "inconnu")
        }
    }
}

extension HostController: VNDocumentCameraViewControllerDelegate {
    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
        let pages = (0..<min(scan.pageCount, 6)).map { scan.imageOfPage(at: $0) }
        controller.dismiss(animated: true)
        read([pages])
    }

    func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
        controller.dismiss(animated: true)
        finish(nil)
    }

    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
        controller.dismiss(animated: true)
        finish(nil, "camera")
    }
}

extension HostController: PHPickerViewControllerDelegate {
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard !results.isEmpty else {
            finish(nil)
            return
        }
        let group = DispatchGroup()
        var images = [UIImage?](repeating: nil, count: results.count)
        for (i, r) in results.enumerated() where r.itemProvider.canLoadObject(ofClass: UIImage.self) {
            group.enter()
            _ = r.itemProvider.loadObject(ofClass: UIImage.self) { object, _ in
                let image = object as? UIImage
                DispatchQueue.main.async {
                    images[i] = image
                    group.leave()
                }
            }
        }
        group.notify(queue: .main) {
            let ok = images.compactMap { $0 }
            if ok.isEmpty { self.finish(nil, "image") } else { self.read(ok.map { [$0] }) }
        }
    }
}

extension HostController: UIDocumentPickerDelegate {
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let url = urls.first, let text = try? String(contentsOf: url, encoding: .utf8) else {
            finish(nil, "lecture")
            return
        }
        finish(text)
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(nil)
    }
}

extension HostController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.request.url?.isFileURL == true ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        pending = nil
        loadPage()
    }
}
