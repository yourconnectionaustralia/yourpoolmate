import Foundation
import Security
import CryptoKit

/// The device key: 32 random bytes as hex, stored as a generic password in the
/// login Keychain. Only its SHA-256 hash is ever sent to the server when pairing.
///
/// A new key means pairing again, so one is only ever made when there is no key
/// at all. If macOS won't hand over the saved key (its prompt was refused or
/// missed, or the Keychain is locked), that is an error and the key stays put.
enum Keychain {
    enum Lookup {
        case found(String)
        case missing
        case blocked
    }

    /// Error code when the key is there but can't be read, or can't be saved.
    static let blockedCode = "KEYCHAIN"

    private static let lock = NSLock()
    /// Read once per launch, so macOS asks at most once, not on every refresh.
    private static var remembered: String?

    /// Which Keychain entry holds the key. Pairing again moves to a new entry,
    /// because macOS may refuse to remove one made by an earlier build.
    private static var account: String {
        get { UserDefaults.standard.string(forKey: "keychainAccount") ?? Config.keychainAccount }
        set { UserDefaults.standard.set(newValue, forKey: "keychainAccount") }
    }

    private static var item: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Config.keychainService,
            kSecAttrAccount as String: account,
        ]
    }

    private static func read() -> Lookup {
        var query = item
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        switch SecItemCopyMatching(query as CFDictionary, &out) {
        case errSecSuccess:
            guard let data = out as? Data, let key = String(data: data, encoding: .utf8), !key.isEmpty else { return .blocked }
            return .found(key)
        case errSecItemNotFound:
            return .missing
        default:
            return .blocked
        }
    }

    /// Adds the key. Never replaces one that is already there.
    private static func add(_ key: String) -> Bool {
        var new = item
        new[kSecAttrLabel as String] = "Your Pool Mate Admin device key"
        new[kSecValueData as String] = Data(key.utf8)
        new[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(new as CFDictionary, nil) == errSecSuccess
    }

    /// Forgets the key. Only for "Unpair" and "Pair again".
    static func delete() {
        lock.lock()
        defer { lock.unlock() }
        // A key macOS wouldn't let us read is left where it is, without another prompt.
        if remembered != nil { SecItemDelete(item as CFDictionary) }
        remembered = nil
        account = "device-key-" + UUID().uuidString.prefix(8).lowercased()
    }

    /// The saved key, or a new one if this Mac has none.
    static func deviceKey() throws -> String {
        lock.lock()
        defer { lock.unlock() }
        if let remembered { return remembered }
        switch read() {
        case let .found(key):
            remembered = key
            return key
        case .blocked:
            throw APIError(status: 0, code: blockedCode,
                           message: "Your Mac didn't let the app read its key. Press Try again, and if your Mac asks, enter your Mac password and choose Always Allow.")
        case .missing:
            var bytes = [UInt8](repeating: 0, count: 32)
            guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
                throw APIError(status: 0, code: blockedCode, message: "Your Mac couldn't make a key for the app. Press Try again.")
            }
            let key = bytes.map { String(format: "%02x", $0) }.joined()
            guard add(key) else {
                throw APIError(status: 0, code: blockedCode, message: "Your Mac couldn't save the app's key in its Keychain. Press Try again.")
            }
            remembered = key
            return key
        }
    }

    static func hash(_ key: String) -> String {
        SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}
