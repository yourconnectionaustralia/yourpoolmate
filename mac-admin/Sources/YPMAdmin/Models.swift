import Foundation

// All decoded with .convertFromSnakeCase ("last_7_days" -> last7Days).

struct Overview: Decodable {
    let generatedAt: String
    let members: MemberSummary
    let memberList: [Member]
    let stripe: StripeInfo
    let resend: ResendInfo
    let email: EmailStats
    let usage: Usage
    let security: SecurityInfo
    let feedbackOpen: Int
    let problems: [Problem]
}

struct MemberSummary: Decodable {
    let total: Int
    let anonymous: Int
    let leftOut: Int?
    let last7Days: Int
    let last30Days: Int
    let activeTrials: Int
    let trialsEndedUnpaid: Int
    let paidLifetime: Int
    let paidAnnual: Int
    let paidTotal: Int
    let givenFree: Int?
    let churned: Int
    let conversionRate: Double?
    let signupsByDay: [DayCount]
}

struct DayCount: Decodable, Identifiable {
    let day: String
    let count: Int
    var id: String { day }
    var date: Date { DateFormat.day(day) ?? .distantPast }
}

struct Member: Decodable, Identifiable, Hashable {
    let id: String
    let email: String?
    let createdAt: String
    let lastSignInAt: String?
    let isAnonymous: Bool
    let provider: String?
    let firstName: String?
    let postcode: String?
    let plan: String?
    let signupRank: Int?
    let foundingMember: Bool?
    let trialEndsAt: String?
    let subscriptionStatus: String?
    let state: String
    let isReal: Bool?
    let cameFrom: String?

    /// Counts towards the numbers: not a guest and not one of James's own accounts.
    var counts: Bool { isReal ?? !isAnonymous }
    var trialEnds: Date? { state == "trial" ? trialEndsAt.flatMap(DateFormat.iso) : nil }
    var trialEndsSort: Date { trialEnds ?? .distantFuture }
    var created: Date { DateFormat.iso(createdAt) ?? .distantPast }
    var lastSeen: Date? { lastSignInAt.flatMap(DateFormat.iso) }
}

struct StripeInfo: Decodable {
    let mode: String
    let error: String?
    let gross30: Int?
    let net30: Int?
    let fees30: Int?
    let refunds30: Int?
    let gross90: Int?
    let net90: Int?
    let charges30: Int?
    let currency: String?
    let byMonth: [MonthNet]?
    let recentCharges: [Charge]?
}

struct MonthNet: Decodable, Identifiable {
    let month: String
    let net: Int
    var id: String { month }
}

struct Charge: Decodable, Identifiable {
    let id: String
    let amount: Int
    let currency: String
    let created: String
    let email: String?
    let description: String?
    let status: String
    let refunded: Bool
}

struct ResendInfo: Decodable {
    let error: String?
    let emails: [ResendEmail]
}

struct ResendEmail: Decodable, Identifiable {
    let id: String
    let to: String?
    let subject: String?
    let createdAt: String
    let lastEvent: String?
}

struct EmailStats: Decodable {
    let sent7Days: Int
    let sent30Days: Int
    let sent90Days: Int
    let failed30Days: Int
    let byKind: [KindCount]
    let recent: [EmailRow]
}

struct KindCount: Decodable, Identifiable {
    let kind: String
    let sent: Int
    let failed: Int
    let skipped: Int
    var id: String { kind }
}

struct EmailRow: Decodable, Identifiable {
    let kind: String
    let status: String
    let toEmail: String?
    let error: String?
    let createdAt: String
    var id: String { "\(kind)|\(toEmail ?? "")|\(createdAt)" }
}

struct Usage: Decodable {
    let tests7Days: Int
    let tests30Days: Int
    let activeTesters30Days: Int
    let askMateQuestions30Days: Int
    let stripReads30Days: Int
    let stripReadsByStatus: [String: Int]
    let pools: Int
}

struct SecurityInfo: Decodable {
    let runs: [SecurityRun]
    let live: [Finding]
}

struct SecurityRun: Decodable, Identifiable {
    let id: String
    let runAt: String
    let source: String
    let summary: String
    let errors: Int
    let warnings: Int
    let infos: Int
    let findings: [Finding]
}

struct Finding: Decodable, Identifiable, Hashable {
    let level: String
    let check: String
    let detail: String
    var id: String { "\(level)|\(check)|\(detail)" }
}

struct Problem: Decodable, Identifiable {
    let when: String
    let what: String
    let detail: String?
    var id: String { "\(when)|\(what)|\(detail ?? "")" }
}

struct FeedbackItem: Decodable, Identifiable, Hashable {
    let source: String
    let id: String
    let createdAt: String
    let from: String?
    let `where`: String?
    let kind: String?
    let rating: Int?
    let text: String
    let device: String?
    var status: String
    var note: String?
    let triagedAt: String?
    var key: String { "\(source):\(id)" }
}

struct FeedbackList: Decodable { let items: [FeedbackItem] }

// ─── EDM ─────────────────────────────────────────────────────

struct Headline: Codable, Equatable {
    var before: String = ""
    var accent: String = ""
    var after: String = ""
}

struct EdmBlock: Codable, Identifiable, Equatable {
    var uid = UUID()
    var type: String = "paragraph"
    var text: String = ""
    var title: String = ""
    var label: String = ""
    var url: String = ""
    var id: UUID { uid }

    enum CodingKeys: String, CodingKey { case type, text, title, label, url }
}

struct EdmDraft: Codable, Equatable {
    var subject: String = ""
    var preheader: String = ""
    var eyebrow: String = ""
    var headline = Headline()
    var blocks: [EdmBlock] = []
    var closing: String = ""
}

struct Rendered: Decodable {
    let subject: String
    let html: String
    let text: String
}

struct EdmResult: Decodable {
    let id: String
    let draft: EdmDraft
    let preview: Rendered
}

struct Campaign: Decodable, Identifiable {
    let id: String
    let prompt: String
    let subject: String
    let preheader: String
    let audience: String?
    let status: String
    let recipients: Int
    let sentCount: Int
    let failedCount: Int
    let error: String?
    let createdAt: String
    let updatedAt: String
    let sentAt: String?
    let draft: EdmDraft?
}

struct CampaignList: Decodable { let campaigns: [Campaign] }

struct AudienceInfo: Decodable {
    let count: Int
    let optedOut: Int
    let heldByAllowlist: Int
    let sample: [String]
    let allowlistOpen: Bool
}

struct SendResult: Decodable {
    let sent: Int
    let failed: Int
    let error: String?
    let test: Bool
}

// ─── Ideas ───────────────────────────────────────────────────

struct Idea: Decodable, Identifiable, Hashable {
    let id: String
    var title: String
    var body: String
    var status: String
    let source: String
    let conversationId: String?
    let createdAt: String
    let updatedAt: String
}

struct IdeaList: Decodable { let ideas: [Idea] }
struct IdeaSaved: Decodable { let idea: Idea }

struct Conversation: Decodable, Identifiable, Hashable {
    let id: String
    let title: String
    let createdAt: String
    let updatedAt: String
}

struct ConversationList: Decodable { let conversations: [Conversation] }

struct ChatMessage: Decodable, Identifiable, Hashable {
    let id: String
    let role: String
    let content: String
    let createdAt: String
}

struct MessageList: Decodable { let messages: [ChatMessage] }
struct ChatReply: Decodable { let conversationId: String; let reply: String }

struct WhoAmI: Decodable { let email: String; let device: String }
struct PairStatus: Decodable { let status: String }
struct SecurityRunResult: Decodable { let run: SecurityRun }
struct OK: Decodable { let ok: Bool? }

// ─── Formatting ──────────────────────────────────────────────

enum DateFormat {
    private static let isoFrac: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    private static let isoPlain = ISO8601DateFormatter()
    private static let dayParser: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func iso(_ s: String) -> Date? {
        if let d = isoFrac.date(from: s) ?? isoPlain.date(from: s) { return d }
        // Postgres style "2026-12-09 01:56:22.925412+00"
        let t = s.replacingOccurrences(of: " ", with: "T")
        let fixed = t.hasSuffix("+00") ? t + ":00" : t
        return isoFrac.date(from: fixed) ?? isoPlain.date(from: fixed)
    }

    static func day(_ s: String) -> Date? { dayParser.date(from: s) }

    static func short(_ s: String?) -> String {
        guard let s, let d = iso(s) else { return "—" }
        return d.formatted(date: .abbreviated, time: .shortened)
    }

    static func relative(_ s: String?) -> String {
        guard let s, let d = iso(s) else { return "—" }
        return d.formatted(.relative(presentation: .named))
    }
}

func money(_ cents: Int?, _ currency: String? = "aud") -> String {
    guard let cents else { return "—" }
    let f = NumberFormatter()
    f.numberStyle = .currency
    f.currencyCode = (currency ?? "aud").uppercased()
    f.locale = Locale(identifier: "en_AU")
    return f.string(from: NSNumber(value: Double(cents) / 100)) ?? "\(cents)"
}

func stateLabel(_ s: String) -> String {
    switch s {
    case "trial": return "In trial"
    case "trial_ended": return "Trial ended"
    case "lifetime": return "Founding lifetime"
    case "paid": return "Paid (annual)"
    case "churned": return "Cancelled"
    default: return "Unknown"
    }
}
