import Foundation

struct APIError: LocalizedError {
    let status: Int
    let code: String
    let message: String
    var errorDescription: String? { message }
}

/// Talks to the `admin-console` edge function. Every call carries the device
/// key from the Keychain in `x-admin-key`; the server checks its hash.
enum API {
    private static let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 170   // Claude calls can take a while
        c.timeoutIntervalForResource = 300
        return URLSession(configuration: c)
    }()

    private static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        return d
    }()

    static func call<T: Decodable>(_ action: String, _ params: [String: Any] = [:], as: T.Type = T.self) async throws -> T {
        if SelfTest.on { // self-test never touches the Keychain or server
            guard let data = SelfTest.sample(action) else { throw URLError(.notConnectedToInternet) }
            return try decoder.decode(T.self, from: data)
        }
        var body = params
        body["action"] = action
        var req = URLRequest(url: Config.functionURL)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(Config.publishableKey, forHTTPHeaderField: "apikey")
        req.setValue(try Keychain.deviceKey(), forHTTPHeaderField: "x-admin-key")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, resp) = try await session.data(for: req)
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            if let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                throw APIError(status: status, code: obj["code"] as? String ?? "HTTP_\(status)",
                               message: obj["error"] as? String ?? obj["message"] as? String ?? "Error \(status)")
            }
            let text = String(data: data, encoding: .utf8) ?? ""
            let message = status == 404
                ? "The admin back end isn't deployed yet (admin-console edge function)."
                : "Error \(status): \(text.prefix(200))"
            throw APIError(status: status, code: "HTTP_\(status)", message: message)
        }
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError(status: status, code: "DECODE", message: "Unexpected reply from the server: \(error)")
        }
    }

    /// Encodes an Encodable (e.g. an EDM draft) into a JSON object for a request body.
    static func object<E: Encodable>(_ value: E) -> Any {
        guard let data = try? JSONEncoder().encode(value),
              let obj = try? JSONSerialization.jsonObject(with: data) else { return [:] }
        return obj
    }
}
