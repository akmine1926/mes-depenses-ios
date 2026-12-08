import UIKit
import Vision
import Security

/// Fichier des dépenses, dans le dossier Documents de l'appli (visible dans l'app Fichiers).
enum Store {
    static var dir: URL { FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0] }
    static var file: URL { dir.appendingPathComponent("depenses.json") }
    static var previous: URL { dir.appendingPathComponent("depenses-precedent.json") }

    /// nil = première ouverture. Une erreur de lecture remonte, pour ne jamais écraser un fichier existant.
    static func load() throws -> String? {
        guard FileManager.default.fileExists(atPath: file.path) else { return nil }
        let text = try String(contentsOf: file, encoding: .utf8)
        try? FileManager.default.removeItem(at: previous)
        try? FileManager.default.copyItem(at: file, to: previous)
        return text
    }

    static func save(_ text: String) throws {
        try Data(text.utf8).write(to: file, options: .atomic)
    }
}

/// Clé API Claude, dans le trousseau iOS. Elle n'est jamais renvoyée à l'interface.
enum KeyStore {
    private static let base: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "mesdepenses",
        kSecAttrAccount as String: "anthropic"
    ]

    static func get() -> String? {
        var q = base
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    static func set(_ key: String) -> Bool {
        SecItemDelete(base as CFDictionary)
        if key.isEmpty { return true }
        var q = base
        q[kSecValueData as String] = Data(key.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }
}

enum Reader {
    /// Remet l'image à l'endroit et limite sa taille.
    static func upright(_ image: UIImage, max limit: CGFloat) -> UIImage {
        let px = CGSize(width: image.size.width * image.scale, height: image.size.height * image.scale)
        let k = min(1, limit / Swift.max(px.width, px.height))
        let size = CGSize(width: (px.width * k).rounded(), height: (px.height * k).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }

    /// Une page de ticket : la photo en JPEG et les mots lus par le téléphone, avec leur position (origine en haut à gauche).
    static func page(_ original: UIImage) -> [String: Any] {
        let image = upright(original, max: 3600)
        var words: [[String: Any]] = []
        if let cg = image.cgImage {
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.recognitionLanguages = ["fr-FR", "en-US"]
            request.usesLanguageCorrection = false
            try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([request])
            for o in request.results ?? [] {
                guard let t = o.topCandidates(1).first?.string else { continue }
                let b = o.boundingBox
                words.append(["t": t, "x": Double(b.minX), "y": Double(1 - b.maxY), "w": Double(b.width), "h": Double(b.height)])
            }
        }
        let jpeg = image.jpegData(compressionQuality: 0.8)?.base64EncodedString() ?? ""
        return ["img": jpeg, "words": words]
    }
}
