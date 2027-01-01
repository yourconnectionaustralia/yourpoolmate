import Foundation

// The "marketing" action: Google Analytics, Buffer, Meta ads and sign-ups for one period.
// The ads part is in AdsView.swift.

struct Marketing: Decodable {
    let generatedAt: String
    let days: Int
    let nextStep: String
    let web: WebNumbers
    let social: SocialNumbers
    let ads: AdsNumbers?
    let signups: SignupNumbers
    let path: [PathStep]
    let attention: [Attention]
}

struct PathStep: Decodable, Identifiable {
    let key: String
    let label: String
    let value: Int?
    let previous: Int?
    var id: String { key }
}

struct Attention: Decodable, Identifiable {
    let level: String
    let title: String
    let detail: String
    let section: String
    var id: String { title + detail }
}

struct NameCount: Decodable, Identifiable {
    let name: String
    let count: Int
    var id: String { name }
}

struct SignupNumbers: Decodable {
    struct Counts: Decodable { let joined: Int; let tested: Int; let paid: Int }
    let current: Counts
    let previous: Counts
    let sources: [NameCount]
    let campaigns: [NameCount]
}

// ─── Website ─────────────────────────────────────────────────

/// Only `configured` and `error` arrive until Google Analytics is connected.
struct WebNumbers: Decodable {
    let configured: Bool
    let error: String?
    let activeNow: Int?
    let site: WebTotalsPair?
    let app: WebTotalsPair?
    let australia: Pair?
    let daily: [WebDay]?
    let sources: [WebSource]?
    let pages: [WebPage]?
    let campaigns: [WebCampaign]?
    let events: [WebEvent]?
    let countries: [NameCount]?
    let devices: [NameCount]?
    let screens: [NameCount]?
}

struct Pair: Decodable { let current: Int; let previous: Int }
struct WebTotalsPair: Decodable { let current: WebTotals; let previous: WebTotals }

struct WebTotals: Decodable {
    let users: Int
    let newUsers: Int
    let sessions: Int
    let views: Int
    let engagementRate: Double
    let avgSeconds: Int
}

struct WebDay: Decodable, Identifiable {
    let day: String
    let users: Int
    let sessions: Int
    let previousUsers: Int
    var id: String { day }
    var date: Date { DateFormat.day(day) ?? .distantPast }
}

struct WebSource: Decodable, Identifiable {
    let name: String
    let kind: String
    let sessions: Int
    let engaged: Int
    let previous: Int
    var id: String { name }
}

struct WebPage: Decodable, Identifiable {
    let path: String
    let views: Int
    let users: Int
    var id: String { path }
}

struct WebCampaign: Decodable, Identifiable {
    let campaign: String
    let source: String
    let sessions: Int
    let engaged: Int
    var id: String { campaign + "|" + source }
}

struct WebEvent: Decodable, Identifiable {
    let name: String
    let label: String
    let count: Int
    let previous: Int
    var id: String { name }
}

// ─── Social ──────────────────────────────────────────────────

struct SocialNumbers: Decodable {
    let configured: Bool
    let error: String?
    let warning: String?
    let updatedAt: String?
    let totals: SocialTotalsPair?
    let channels: [SocialChannel]?
    let posts: [SocialPost]?
    let waiting: [SocialPost]?
    let drafts: [SocialPost]?
    let failed: [SocialPost]?
}

struct SocialTotalsPair: Decodable { let current: SocialTotals; let previous: SocialTotals }

struct SocialTotals: Decodable {
    let posts: Int
    let seen: Int
    let interactions: Int
    let comments: Int
    let clicks: Int
    let follows: Int
}

struct SocialChannel: Decodable, Identifiable {
    let id: String
    let name: String
    let service: String
    let link: String?
    let disconnected: Bool
    let paused: Bool
    let waiting: Int
    let lastWaitingAt: String?
    let current: SocialTotals
    let previous: SocialTotals
}

struct SocialPost: Decodable, Identifiable {
    let id: String
    let service: String
    let kind: String
    let text: String
    let at: String?
    let link: String?
    let thumbnail: String?
    let campaign: String?
    let hasNumbers: Bool
    let seen: Int
    let reactions: Int
    let comments: Int
    let shares: Int
    let saves: Int
    let clicks: Int
    let visits: Int?
    let visitsShared: Bool
    let error: String?

    var interactions: Int { reactions + comments + shares + saves }
    var date: Date { DateFormat.iso(at ?? "") ?? .distantPast }
}

func networkName(_ service: String) -> String {
    switch service {
    case "facebook": return "Facebook"
    case "instagram": return "Instagram"
    case "tiktok": return "TikTok"
    case "youtube": return "YouTube"
    case "linkedin": return "LinkedIn"
    default: return service.capitalized
    }
}
