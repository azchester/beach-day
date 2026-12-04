import SwiftUI
import Capacitor
import GoogleSignIn
import CryptoKit
import Security
import UniformTypeIdentifiers

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SnapdlyBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

final class SnapdlyBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SnapdlyGoogleSignIn())
        bridge?.registerPluginInstance(SnapdlyQueueCipher())
        bridge?.registerPluginInstance(SnapdlyDrawingExport())
    }
}

@objc(SnapdlyGoogleSignIn)
final class SnapdlyGoogleSignIn: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SnapdlyGoogleSignIn"
    let jsName = "SnapdlyGoogleSignIn"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)]

    @objc func signIn(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let presenter = self.bridge?.viewController,
                  let key = Bundle.main.object(forInfoDictionaryKey: "SnapdlyFirebaseApiKey") as? String,
                  let backend = self.getConfig().getString("backendOrigin") else {
                call.reject("Google sign-in is unavailable.")
                return
            }
            do {
                let google = GIDSignIn.sharedInstance
                let account = try await google.signIn(withPresenting: presenter).user
                defer { google.signOut() }
                guard let credential = account.idToken?.tokenString else {
                    call.reject("Google could not verify this account.")
                    return
                }
                // Exchange the Google credential for the Firebase ID token accepted by Snapdly.
                var endpoint = URLComponents(string: "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp")!
                endpoint.queryItems = [URLQueryItem(name: "key", value: key)]
                var request = URLRequest(url: endpoint.url!)
                request.httpMethod = "POST"
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.setValue(Bundle.main.bundleIdentifier, forHTTPHeaderField: "X-Ios-Bundle-Identifier")
                request.httpBody = try JSONEncoder().encode(FirebaseRequest(
                    postBody: "providerId=google.com&id_token=" + credential, requestUri: backend))
                let (data, response) = try await URLSession.shared.data(for: request)
                guard (response as? HTTPURLResponse)?.statusCode == 200,
                      let token = try? JSONDecoder().decode(FirebaseResponse.self, from: data).idToken,
                      !token.isEmpty else {
                    call.reject("Firebase could not complete Google sign-in. Please try again.")
                    return
                }
                call.resolve(["idToken": token])
            } catch {
                if (error as NSError).domain == kGIDSignInErrorDomain && (error as NSError).code == GIDSignInError.canceled.rawValue {
                    call.reject("Google sign-in was canceled.")
                } else {
                    call.reject("Google sign-in could not finish. Check your connection and try again.")
                }
            }
        }
    }

    private struct FirebaseRequest: Encodable {
        let postBody: String
        let requestUri: String
        let returnSecureToken = true
    }

    private struct FirebaseResponse: Decodable {
        let idToken: String
    }
}

@objc(SnapdlyDrawingExport)
final class SnapdlyDrawingExport: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    let identifier = "SnapdlyDrawingExport"
    let jsName = "SnapdlyDrawingExport"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)
    ]

    private var pickerRequest: (call: CAPPluginCall, name: String, deadline: ContinuousClock.Instant)?
    private var selection: (token: String, folder: URL, name: String, deadline: ContinuousClock.Instant)?

    static func clearAbandonedExport() {
        // Remove plaintext left by the file-based picker in earlier releases.
        let files = FileManager.default
        try? files.removeItem(at: files.temporaryDirectory.appendingPathComponent("DrawingExport", isDirectory: true))
    }

    @objc func pick(_ call: CAPPluginCall) {
        guard let name = call.getString("name"),
              name.range(of: #"\Asnapdly-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.png\z"#,
                         options: .regularExpression) != nil,
              let validFor = call.getInt("validFor"), (1...900_000).contains(validFor) else {
            call.reject("The drawing picker is unavailable.")
            return
        }
        let deadline = ContinuousClock.now.advanced(by: .milliseconds(validFor))
        DispatchQueue.main.async { [self] in
            guard pickerRequest == nil, let host = bridge?.viewController, host.presentedViewController == nil else {
                call.reject("The drawing picker is unavailable.")
                return
            }
            selection = nil
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
            picker.delegate = self
            picker.isModalInPresentation = true
            pickerRequest = (call, name, deadline)
            host.present(picker, animated: true)
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let request = pickerRequest else { return }
        pickerRequest = nil
        guard let folder = urls.first else { request.call.resolve(); return }
        guard ContinuousClock.now < request.deadline else {
            request.call.reject("Unlock caregiver access to save this drawing.")
            return
        }
        let token = UUID().uuidString
        selection = (token, folder, request.name, request.deadline)
        request.call.resolve(["token": token])
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        let call = pickerRequest?.call
        pickerRequest = nil
        call?.resolve()
    }

    @objc func save(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [self] in
            guard let destination = selection, call.getString("token") == destination.token,
                  ContinuousClock.now < destination.deadline else {
                call.reject("Unlock caregiver access to save this drawing.")
                return
            }
            selection = nil
            DispatchQueue.global(qos: .userInitiated).async {
                let signature: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]
                guard let png = call.getString("png"), let bytes = Data(base64Encoded: png),
                      bytes.starts(with: signature) else {
                    call.reject("The drawing is not a valid PNG.")
                    return
                }
                let folder = destination.folder
                let granted = folder.startAccessingSecurityScopedResource()
                defer { if granted { folder.stopAccessingSecurityScopedResource() } }
                var coordinationError: NSError?
                var saved = false
                NSFileCoordinator().coordinate(writingItemAt: folder, options: .forMerging, error: &coordinationError) { directory in
                    guard ContinuousClock.now < destination.deadline else { return }
                    let file = directory.appendingPathComponent(destination.name)
                    do {
                        try bytes.write(to: file, options: .withoutOverwriting)
                        saved = true
                    } catch { /* Report the failed export to the caregiver. */ }
                }
                if saved && coordinationError == nil { call.resolve(["saved": true]) }
                else { call.reject("Reopen the drawing and choose a writable folder that does not already contain it.") }
            }
        }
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
