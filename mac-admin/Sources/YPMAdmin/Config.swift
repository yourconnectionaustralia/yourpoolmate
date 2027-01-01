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
    /// "device-key" was 1.1.0 and earlier, which could overwrite its own key.
    static let keychainAccount = "device-key-2"

    static let appURL = URL(string: "https://app.yourpoolmate.com.au")!
    static let supabaseDashboard = URL(string: "https://supabase.com/dashboard/project/chmjvbuesynicrmtkrqp")!
    static let stripeDashboard = URL(string: "https://dashboard.stripe.com")!
    static let resendDashboard = URL(string: "https://resend.com/emails")!

    // Website, social and ads. Their keys are Supabase secrets, never in this app.
    static let supabaseSecrets = URL(string: "https://supabase.com/dashboard/project/chmjvbuesynicrmtkrqp/functions/secrets")!
    static let analyticsHome = URL(string: "https://analytics.google.com/analytics/web/#/a410572286p557185391/reports/intelligenthome")!
    static let analyticsAdmin = URL(string: "https://analytics.google.com/analytics/web/#/a410572286p557185391/admin")!
    static let googleDataAPI = URL(string: "https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com")!
    static let googleServiceAccounts = URL(string: "https://console.cloud.google.com/iam-admin/serviceaccounts")!
    static let bufferHome = URL(string: "https://publish.buffer.com")!
    static let bufferKeys = URL(string: "https://publish.buffer.com/settings/api")!
    static let adsManager = URL(string: "https://adsmanager.facebook.com/adsmanager/manage/ads?act=1192962536547008")!
    static let metaApps = URL(string: "https://developers.facebook.com/apps/")!
    static let metaSystemUsers = URL(string: "https://business.facebook.com/settings/system-users?business_id=1871995214003007")!
}
