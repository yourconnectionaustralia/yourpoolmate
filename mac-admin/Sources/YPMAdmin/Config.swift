import Foundation

/// Public settings only. Nothing secret lives in the app bundle: the device key
/// that unlocks the admin back end is created on first run and kept in the
/// macOS Keychain, and every privileged call (Stripe, Resend, Claude, the
/// service role) happens inside the `admin-console` Supabase edge function.
enum Config {
    static let supabaseURL = URL(string: "https://chmjvbuesynicrmtkrqp.supabase.co")!
    /// Supabase publishable key. Public by design, the same key the web app ships.
    static let publishableKey = "sb_publishable_zJ_dI1XA9u4044FdV5y7cA_iZL-SDed"
    static var functionURL: URL { supabaseURL.appendingPathComponent("functions/v1/admin-console") }

    static let keychainService = "au.com.yourpoolmate.admin"
    static let keychainAccount = "device-key"

    static let appURL = URL(string: "https://app.yourpoolmate.com.au")!
    static let supabaseDashboard = URL(string: "https://supabase.com/dashboard/project/chmjvbuesynicrmtkrqp")!
    static let stripeDashboard = URL(string: "https://dashboard.stripe.com")!
    static let resendDashboard = URL(string: "https://resend.com/emails")!
}
