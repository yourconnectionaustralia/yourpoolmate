import SwiftUI

// Paid Facebook and Instagram ads, read from Meta. Look only: nothing here
// can change an ad or spend money.

// ─── What the server sends ───────────────────────────────────

/// Only `configured` and `error` arrive until Meta is connected.
struct AdsNumbers: Decodable {
    let configured: Bool
    let error: String?
    let currency: String?
    let totals: AdTotalsSet?
    let joined: Int?
    let campaigns: [AdCampaign]?
    let ads: [PaidAd]?
}

struct AdTotalsSet: Decodable { let current: AdTotals; let previous: AdTotals; let today: AdTotals }

/// Money is in cents.
struct AdTotals: Decodable {
    let spend: Int
    let shown: Int
    let reach: Int
    let clicks: Int
}

struct AdCampaign: Decodable, Identifiable {
    let id: String
    let name: String
    let state: String
    let dailyBudget: Int?
    let lifetimeBudget: Int?
    let starts: String?
    let ends: String?
}

struct PaidAd: Decodable, Identifiable {
    let id: String
    let name: String
    let state: String
    let problem: String?
    let audience: String?
    let title: String?
    let text: String?
    let thumbnail: String?
    let link: String?
    let tag: String?
    let starts: String?
    let ends: String?
    let spend: Int
    let shown: Int
    let clicks: Int
    let visits: Int?
    let joined: Int?
}

/// Meta's own day, so a midnight start in Melbourne reads as that date anywhere.
private func adDay(_ s: String?) -> String? {
    guard let s, let d = DateFormat.iso(s) else { return nil }
    var style = Date.FormatStyle.dateTime.day().month()
    style.timeZone = TimeZone(identifier: "Australia/Melbourne") ?? .current
    return d.formatted(style)
}

/// An end of midnight on the 18th means the 17th is the last day.
private func adLastDay(_ s: String?) -> String? {
    guard let s, let d = DateFormat.iso(s) else { return nil }
    return adDay(ISO8601DateFormatter().string(from: d.addingTimeInterval(-60)))
}

private func each(_ cents: Int, _ count: Int, _ currency: String?) -> String? {
    count > 0 && cents > 0 ? money(Int((Double(cents) / Double(count)).rounded()), currency) : nil
}

struct AdStateLabel: View {
    let state: String
    var starts: String? = nil

    private var look: (text: String, icon: String, color: Color) {
        switch state {
        case "running": return ("Running", "play.circle.fill", .green)
        case "scheduled": return (adDay(starts).map { "Starts \($0)" } ?? "Scheduled", "calendar", .secondary)
        case "review": return ("Meta is checking it", "hourglass", .secondary)
        case "rejected": return ("Rejected", "xmark.octagon.fill", .red)
        case "problem": return ("Has a problem", "exclamationmark.triangle.fill", .orange)
        case "finished": return ("Finished", "checkmark.circle", .secondary)
        default: return ("Paused", "pause.circle", .secondary)
        }
    }

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: look.icon).foregroundStyle(look.color).accessibilityHidden(true)
            Text(look.text)
        }
        .font(.caption.weight(.medium))
    }
}

// ─── The screen ──────────────────────────────────────────────

struct AdsView: View {
    var body: some View {
        NeedsMarketing { m in
            if let a = m.ads {
                if !a.configured {
                    SetupCard.meta
                } else if let e = a.error {
                    ProblemNote(text: e)
                }
                if let t = a.totals { numbers(m, a, t) }
            } else {
                ProblemNote(text: "The back end hasn't been updated yet, so there are no ad numbers to show.")
            }
        }
    }

    @ViewBuilder private func numbers(_ m: Marketing, _ a: AdsNumbers, _ t: AdTotalsSet) -> some View {
        let now = t.current, before = t.previous
        LazyVGrid(columns: tileGrid, spacing: 12) {
            StatTile(title: "Spent", value: money(now.spend, a.currency), detail: "\(money(before.spend, a.currency)) in the \(m.days) days before")
            StatTile(title: "Times shown", value: now.shown.formatted(), detail: "to \(now.reach.formatted()) people. \(before.shown.formatted()) before")
            StatTile(title: "Link clicks", value: now.clicks.formatted(), detail: each(now.spend, now.clicks, a.currency).map { "\($0) each. \(before.clicks.formatted()) before" } ?? "\(before.clicks.formatted()) before")
            StatTile(title: "Joined from the ads", value: (a.joined ?? 0).formatted(), detail: each(now.spend, a.joined ?? 0, a.currency).map { "\($0) each" } ?? "from Meta ads in this time")
            StatTile(title: "Today so far", value: money(t.today.spend, a.currency), detail: "shown \(t.today.shown.formatted()) times, \(t.today.clicks.formatted()) link clicks")
        }
        ForEach(m.attention.filter { $0.section == "ads" }) { x in
            AttentionRow(level: x.level, title: x.title, detail: x.detail)
        }
        let campaigns = a.campaigns ?? []
        if !campaigns.isEmpty {
            Card(title: campaigns.count == 1 ? "Campaign" : "Campaigns") {
                ForEach(campaigns) { CampaignRow(campaign: $0, currency: a.currency) }
            }
        }
        Card(title: "Ads", trailing: AnyView(Link("Open Ads Manager", destination: Config.adsManager).font(.caption))) {
            let ads = a.ads ?? []
            if ads.isEmpty { EmptyNote(text: "No ads in the account.") } else { AdHeader() }
            ForEach(ads) { ad in
                Divider()
                AdRow(ad: ad, currency: a.currency)
            }
        }
        Text("From Meta, full days up to yesterday, the same as the website numbers. Visits and Joined are matched by each ad's link tag. Visits are usually lower than clicks: some people leave before the page opens, or block tracking.")
            .font(.caption).foregroundStyle(.secondary)
    }
}

struct CampaignRow: View {
    let campaign: AdCampaign
    let currency: String?

    private var plan: String {
        var parts: [String] = []
        if let d = campaign.dailyBudget { parts.append("\(money(d, currency)) a day") }
        else if let l = campaign.lifetimeBudget { parts.append("\(money(l, currency)) in total") }
        if let s = adDay(campaign.starts), let e = adLastDay(campaign.ends) { parts.append("\(s) to \(e)") }
        else if let s = adDay(campaign.starts) { parts.append("from \(s), no end date") }
        return parts.joined(separator: ", ")
    }

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(campaign.name).fontWeight(.medium)
                Text(plan).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            AdStateLabel(state: campaign.state, starts: campaign.starts)
        }
        .accessibilityElement(children: .combine)
    }
}

private let adColumns: [(label: String, width: CGFloat)] = [
    ("Spent", 64), ("Shown", 56), ("Clicks", 46), ("Per click", 58), ("Visits", 46), ("Joined", 46),
]

private struct AdHeader: View {
    var body: some View {
        HStack(spacing: 8) {
            Spacer()
            ForEach(adColumns, id: \.label) { c in
                Text(c.label).font(.caption).foregroundStyle(.secondary).frame(width: c.width, alignment: .trailing)
            }
        }
        .accessibilityHidden(true)
    }
}

private struct AdRow: View {
    let ad: PaidAd
    let currency: String?

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            AsyncImage(url: ad.thumbnail.flatMap(URL.init(string:))) { $0.resizable().scaledToFill() } placeholder: {
                Rectangle().fill(Color.secondary.opacity(0.15)).overlay(Image(systemName: "photo").foregroundStyle(.tertiary))
            }
            .frame(width: 44, height: 44)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 2) {
                Text(ad.name).lineLimit(1).help(ad.text ?? ad.name)
                if let t = ad.title { Text(t).font(.caption).foregroundStyle(.secondary).lineLimit(1) }
                HStack(spacing: 8) {
                    AdStateLabel(state: ad.state, starts: ad.starts)
                    if let url = ad.link.flatMap(URL.init(string:)) { Link("See the ad", destination: url).font(.caption) }
                }
                if let p = ad.problem { Text(p).font(.caption).foregroundStyle(.orange).lineLimit(2) }
            }
            Spacer(minLength: 8)
            let values: [String?] = [
                money(ad.spend, currency), ad.shown.formatted(), ad.clicks.formatted(),
                each(ad.spend, ad.clicks, currency), ad.visits?.formatted(), ad.joined?.formatted(),
            ]
            ForEach(Array(zip(adColumns, values)), id: \.0.label) { c, v in
                Text(v ?? "–").monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                    .foregroundStyle(v == nil ? .tertiary : .primary)
                    .frame(width: c.width, alignment: .trailing)
                    .help(help(c.label, missing: v == nil))
                    .accessibilityLabel("\(c.label) \(v ?? "not counted")")
            }
        }
    }

    private func help(_ column: String, missing: Bool) -> String {
        switch column {
        case "Per click": return missing ? "No paid clicks yet" : "What each link click cost"
        case "Visits", "Joined":
            if ad.tag == nil { return "This ad's link has no tag, so this can't be counted" }
            if missing { return "Needs Google Analytics" }
            return column == "Visits" ? "Website visits from this ad's link" : "People who signed up after coming from this ad"
        default: return column
        }
    }
}

/// The short version on the Dashboard.
struct AdsCard: View {
    let ads: AdsNumbers
    let days: Int

    var body: some View {
        Card(title: "Paid ads, last \(days) days", trailing: AnyView(OpenButton(section: .ads))) {
            ForEach((ads.ads ?? []).prefix(5)) { ad in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ad.name).lineLimit(1)
                        AdStateLabel(state: ad.state, starts: ad.starts)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("\(money(ad.spend, ads.currency)) spent").monospacedDigit().fontWeight(.medium)
                        Text("\(ad.clicks) clicks, \(ad.joined ?? 0) joined").font(.caption).foregroundStyle(.secondary)
                    }
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}

extension SetupCard {
    static var meta: SetupCard {
        SetupCard(title: "Connect Meta ads", intro: "Once, about ten minutes. This key can only look at your ads. It can't change them or spend money.", steps: [
            Step(id: 1, text: "Make an app called YPM Admin. Choose the use case for the Marketing API and the Your Pool Mate business. It's only there to hold the key.", link: ("Open Meta apps", Config.metaApps)),
            Step(id: 2, text: "In business settings, open System users and add one called ypm-admin with the Employee role.", link: ("Open system users", Config.metaSystemUsers)),
            Step(id: 3, text: "Assign two things to it: the YPM Admin app, and the Your Pool Mate ad account with only View performance turned on."),
            Step(id: 4, text: "Press Generate token. Pick YPM Admin, set it to never expire, and tick only ads_read. Copy the key."),
            Step(id: 5, text: "In Supabase, add a secret with the name below and paste the key as its value.", link: ("Open Supabase secrets", Config.supabaseSecrets), copy: "META_ADS_TOKEN"),
        ])
    }
}
