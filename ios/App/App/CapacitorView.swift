import SwiftUI
import Capacitor
import CryptoKit
import Security

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SnapdlyBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

final class SnapdlyBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SnapdlyQueueCipher())
        bridge?.registerPluginInstance(SnapdlyDrawingExport())
    }
}

@objc(SnapdlyDrawingExport)
final class SnapdlyDrawingExport: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    let identifier = "SnapdlyDrawingExport"
    let jsName = "SnapdlyDrawingExport"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)]

    private var pending: (call: CAPPluginCall, directory: URL)?

    private static var stagingDirectory: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("DrawingExport", isDirectory: true)
    }

    static func clearAbandonedExport() {
        try? FileManager.default.removeItem(at: stagingDirectory)
    }

    @objc func save(_ call: CAPPluginCall) {
        let signature: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]
        guard let name = call.getString("name"),
              name.range(of: #"\Asnapdly-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.png\z"#,
                         options: .regularExpression) != nil,
              let png = call.getString("png"), let data = Data(base64Encoded: png),
              data.starts(with: signature) else {
            call.reject("The drawing is not a valid PNG.")
            return
        }
        DispatchQueue.main.async { [self] in
            guard pending == nil, let host = bridge?.viewController, host.presentedViewController == nil else {
                call.reject("The drawing picker is unavailable.")
                return
            }
            let files = FileManager.default
            let directory = Self.stagingDirectory
            let file = directory.appendingPathComponent(name)
            do {
                if files.fileExists(atPath: directory.path) { try files.removeItem(at: directory) }
                try files.createDirectory(at: directory, withIntermediateDirectories: true)
                try data.write(to: file, options: [.atomic, .completeFileProtection])
                let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
                picker.delegate = self
                picker.isModalInPresentation = true
                pending = (call, directory)
                host.present(picker, animated: true)
            } catch {
                try? files.removeItem(at: directory)
                call.reject("The drawing could not be prepared for export.")
            }
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finish(saved: !urls.isEmpty)
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(saved: false)
    }

    private func finish(saved: Bool) {
        guard let export = pending else { return }
        pending = nil
        try? FileManager.default.removeItem(at: export.directory)
        export.call.resolve(["saved": saved])
    }
}

@objc(SnapdlyQueueCipher)
final class SnapdlyQueueCipher: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SnapdlyQueueCipher"
    let jsName = "SnapdlyQueueCipher"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seal", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restoreSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "persistSession", returnType: CAPPluginReturnPromise)
    ]

    private let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.snapdly.app.play-queue",
        kSecAttrAccount as String: "aes-gcm-v1"
    ]

    private func readKey() throws -> SymmetricKey? {
        var lookup = query
        lookup[kSecReturnData as String] = true
        lookup[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(lookup as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data, data.count == 32 else {
            throw NSError(domain: NSOSStatusErrorDomain, code: Int(status))
        }
        return SymmetricKey(data: data)
    }

    @objc func prepare(_ call: CAPPluginCall) {
        do {
            if try readKey() == nil {
                let key = SymmetricKey(size: .bits256)
                var record = query
                record[kSecValueData as String] = key.withUnsafeBytes { Data($0) }
                record[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
                let status = SecItemAdd(record as CFDictionary, nil)
                guard status == errSecSuccess || status == errSecDuplicateItem else {
                    throw NSError(domain: NSOSStatusErrorDomain, code: Int(status))
                }
            }
            call.resolve()
        } catch {
            call.reject("Protected play storage is unavailable.", "\((error as NSError).code)")
        }
    }

    @objc func seal(_ call: CAPPluginCall) {
        do {
            guard let text = call.getString("text"), let key = try readKey(),
                  let sealed = try AES.GCM.seal(Data(text.utf8), using: key).combined else {
                call.reject("Protected play storage is unavailable.")
                return
            }
            call.resolve(["sealed": sealed.base64EncodedString()])
        } catch {
            call.reject("The play record could not be encrypted.")
        }
    }

    @objc func open(_ call: CAPPluginCall) {
        do {
            guard let encoded = call.getString("sealed"), let sealed = Data(base64Encoded: encoded),
                  let key = try readKey() else {
                call.reject("Protected play storage is unavailable.")
                return
            }
            let data = try AES.GCM.open(AES.GCM.SealedBox(combined: sealed), using: key)
            guard let text = String(data: data, encoding: .utf8) else {
                call.reject("The play record could not be read.")
                return
            }
            call.resolve(["text": text])
        } catch {
            call.reject("The play record could not be read.")
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        let status = SecItemDelete(query as CFDictionary)
        if status == errSecSuccess || status == errSecItemNotFound {
            call.resolve()
        } else {
            call.reject("The play storage key could not be removed.")
        }
    }

    private let cookieName = "snapdly_session"

    private var backend: URL? {
        guard let origin = getConfig().getString("backendOrigin"),
              let url = URL(string: origin), url.scheme == "https" else { return nil }
        return url
    }

    private func sessionQuery(_ url: URL) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.snapdly.app.session",
            kSecAttrAccount as String: url.absoluteString
        ]
    }

    @objc func restoreSession(_ call: CAPPluginCall) {
        guard let url = backend else {
            call.reject("The tablet backend is unavailable.")
            return
        }
        var lookup = sessionQuery(url)
        lookup[kSecReturnData as String] = true
        lookup[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(lookup as CFDictionary, &result)
        if status == errSecItemNotFound {
            call.resolve()
            return
        }
        guard status == errSecSuccess, let data = result as? Data,
              let value = String(data: data, encoding: .utf8),
              value.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else {
            call.reject("The tablet session could not be restored.")
            return
        }
        let cookies = HTTPCookie.cookies(withResponseHeaderFields: [
            "Set-Cookie": "\(cookieName)=\(value); Path=/; Secure; HttpOnly; SameSite=Strict"
        ], for: url)
        HTTPCookieStorage.shared.setCookies(cookies, for: url, mainDocumentURL: nil)
        call.resolve()
    }

    @objc func persistSession(_ call: CAPPluginCall) {
        guard let url = backend else {
            call.reject("The tablet backend is unavailable.")
            return
        }
        let jar = HTTPCookieStorage.shared
        let cookie = jar.cookies(for: url)?.first { $0.name == cookieName }
        let query = sessionQuery(url)
        var status: OSStatus
        if call.getBool("clear") == true {
            if let cookie { jar.deleteCookie(cookie) }
            status = SecItemDelete(query as CFDictionary)
            if status == errSecItemNotFound { status = errSecSuccess }
        } else if let cookie, cookie.value.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil {
            let data = Data(cookie.value.utf8)
            status = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
            if status == errSecItemNotFound {
                var record = query
                record[kSecValueData as String] = data
                record[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
                status = SecItemAdd(record as CFDictionary, nil)
            }
        } else {
            status = errSecItemNotFound
        }
        if status == errSecSuccess {
            call.resolve()
        } else {
            call.reject("The tablet session could not be saved.")
        }
    }
}
