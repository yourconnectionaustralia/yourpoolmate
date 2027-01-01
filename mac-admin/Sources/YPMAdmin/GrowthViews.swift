import SwiftUI
import Charts

// ─── Shared pieces ───────────────────────────────────────────

struct PeriodPicker: View {
    @EnvironmentObject var state: AppState
    var body: some View {
        Picker("Period", selection: $state.days) {
            Text("7 days").tag(7)
            Text("28 days").tag(28)
            Text("90 days").tag(90)
        }
        .pickerStyle(.segmented)
        .help("The days covered by the website, social and ad numbers")
    }
}

/// The count before, not a percentage: "up 136%" from 11 people says very little.
struct ChangeLabel: View {
    let now: Int
    let before: Int
    var body: some View {
        Label("\(before.formatted()) before", systemImage: now > before ? "arrow.up.right" : now < before ? "arrow.down.right" : "equal")
            .labelStyle(.titleAndIcon)
            .font(.caption)
            .foregroundStyle(.secondary)
            .accessibilityLabel(now > before ? "up from \(before)" : now < before ? "down from \(before)" : "same as before")
    }
}

struct OpenButton: View {
    @EnvironmentObject var state: AppState
    let section: Section
    var body: some View {
        Button("Open \(section.rawValue)") { state.section = section }.buttonStyle(.link).font(.caption)
    }
}

struct ProblemNote: View {
    let text: String
    var body: some View {
        Label(text, systemImage: "exclamationmark.triangle")
            .foregroundStyle(.orange)
            .textSelection(.enabled)
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.background.secondary, in: RoundedRectangle(cornerRadius: 12))
    }
}

struct BarItem: Identifiable {
    let name: String
    let value: Int
    var note: String? = nil
    var muted = false
    var id: String { name }
}

/// A ranked list with a thin bar under each name.
struct BarList: View {
    let items: [BarItem]
    var empty = "Nothing yet."

    var body: some View {
        let top = max(items.map(\.value).max() ?? 1, 1)
        if items.isEmpty { Text(empty).foregroundStyle(.secondary) }
        ForEach(items) { item in
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline) {
                    Text(item.name).lineLimit(1).truncationMode(.middle).help(item.name)
                    Spacer()
                    if let n = item.note { Text(n).font(.caption).foregroundStyle(.secondary) }
                    Text(item.value.formatted()).monospacedDigit().fontWeight(.medium).frame(minWidth: 36, alignment: .trailing)
                }
                GeometryReader { g in
                    RoundedRectangle(cornerRadius: 2)
                        .fill(item.muted ? Color.secondary.opacity(0.35) : Brand.ocean)
                        .frame(width: item.value == 0 ? 0 : max(3, g.size.width * CGFloat(item.value) / CGFloat(top)))
                }
                .frame(height: 5)
                .accessibilityHidden(true)
            }
            .accessibilityElement(children: .combine)
        }
    }
}

struct VisitorsChart: View {
    let days: [WebDay]
    @State private var pointed: Date?

    private var picked: WebDay? {
        guard let pointed else { return nil }
        return days.min { abs($0.date.timeIntervalSince(pointed)) < abs($1.date.timeIntervalSince(pointed)) }
    }

    /// Five dates or so, none so close to the edge that it gets cut off.
    private var ticks: [Date] {
        let gap = max(1, days.count / 5)
        return stride(from: gap / 2, to: days.count - 1, by: gap).map { days[$0].date }
    }

    var body: some View {
        let now = "These \(days.count) days", before = "The \(days.count) before"
        Chart {
            ForEach(days) { d in
                LineMark(x: .value("Day", d.date, unit: .day), y: .value("Visitors", d.previousUsers), series: .value("When", before))
                    .foregroundStyle(by: .value("When", before))
                    .lineStyle(StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
            }
            ForEach(days) { d in
                LineMark(x: .value("Day", d.date, unit: .day), y: .value("Visitors", d.users), series: .value("When", now))
                    .foregroundStyle(by: .value("When", now))
                    .lineStyle(StrokeStyle(lineWidth: 2))
            }
            if let p = picked {
                RuleMark(x: .value("Day", p.date, unit: .day))
                    .foregroundStyle(.secondary.opacity(0.5))
                    .annotation(position: .top, overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(p.date.formatted(.dateTime.weekday().day().month())).font(.caption.weight(.semibold))
                            Text("\(p.users) visitors, \(p.previousUsers) before").font(.caption)
                        }
                        .padding(8)
                        .background(.background, in: RoundedRectangle(cornerRadius: 6))
                        .overlay(RoundedRectangle(cornerRadius: 6).stroke(.quaternary))
                    }
            }
        }
        .chartForegroundStyleScale([now: Brand.ocean, before: Color.secondary.opacity(0.7)])
        .chartXSelection(value: $pointed)
        .chartXAxis {
            AxisMarks(values: ticks) { _ in
                AxisGridLine()
                AxisValueLabel(format: .dateTime.day().month(), anchor: .top)
            }
        }
        .chartYAxis { AxisMarks(values: .automatic(desiredCount: 3)) }
        .chartLegend(position: .bottom, alignment: .leading)
        .frame(height: 190)
    }
}

/// Numbered steps with links, shown until a source is connected.
struct SetupCard: View {
    struct Step: Identifiable {
        let id: Int
        let text: String
        var link: (label: String, url: URL)? = nil
        var copy: String? = nil
    }
    let title: String
    let intro: String
    let steps: [Step]
    @EnvironmentObject var state: AppState

    var body: some View {
        Card(title: title) {
            Text(intro).foregroundStyle(.secondary)
            ForEach(steps) { s in
                HStack(alignment: .top, spacing: 12) {
                    Text("\(s.id)").font(.headline).foregroundStyle(Brand.ocean).frame(width: 18, alignment: .trailing)
                    VStack(alignment: .leading, spacing: 6) {
                        Text(s.text).fixedSize(horizontal: false, vertical: true)
                        HStack(spacing: 14) {
                            if let l = s.link { Link(l.label, destination: l.url) }
                            if let c = s.copy {
                                Button("Copy \(c)") {
                                    NSPasteboard.general.clearContents()
                                    NSPasteboard.general.setString(c, forType: .string)
                                }
                            }
                        }
                    }
                }
            }
            Button("Check again") { Task { await state.loadMarketing(fresh: true) } }
                .disabled(state.marketingLoading)
        }
    }

    static var analytics: SetupCard {
        SetupCard(title: "Connect Google Analytics", intro: "Once, about ten minutes. Google gives this admin its own read-only sign-in.", steps: [
            Step(id: 1, text: "Turn on the Google Analytics Data API. Make a project first if Google asks; any name will do.", link: ("Open Google Cloud", Config.googleDataAPI)),
            Step(id: 2, text: "Create a service account called ypm-admin. Skip the optional roles. Copy its email address.", link: ("Open service accounts", Config.googleServiceAccounts)),
            Step(id: 3, text: "Open that account, then Keys, Add key, Create new key, JSON. A small file downloads."),
            Step(id: 4, text: "In Analytics, open Property access management, add that email address and choose Viewer.", link: ("Open Analytics admin", Config.analyticsAdmin)),
            Step(id: 5, text: "In Supabase, add a secret with the name below. For its value, paste everything in the downloaded file. Then delete the file.", link: ("Open Supabase secrets", Config.supabaseSecrets), copy: "GA4_SERVICE_ACCOUNT"),
        ])
    }

    static var buffer: SetupCard {
        SetupCard(title: "Connect Facebook and Instagram", intro: "Once, about two minutes. Buffer already sends your posts, and it keeps the numbers for each one.", steps: [
            Step(id: 1, text: "In Buffer, make an API key. If it asks what the key can do, reading is enough: account, posts and insights. Copy the key.", link: ("Open Buffer's API page", Config.bufferKeys)),
            Step(id: 2, text: "In Supabase, add a secret with the name below and paste the key as its value.", link: ("Open Supabase secrets", Config.supabaseSecrets), copy: "BUFFER_API_KEY"),
        ])
    }
}

/// Needs the website and social numbers to load first.
struct NeedsMarketing<Content: View>: View {
    @EnvironmentObject var state: AppState
    @ViewBuilder var content: (Marketing) -> Content
    var body: some View {
        Group {
            if let m = state.marketing {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if let e = state.marketingError { ProblemNote(text: e) }
                        content(m)
                    }
                    .pagePadding()
                }
            } else if let e = state.marketingError {
                VStack(spacing: 12) {
                    ProblemNote(text: e)
                    Button("Try again") { Task { await state.loadMarketing(fresh: true) } }
                }.pagePadding().frame(maxHeight: .infinity, alignment: .top)
            } else {
                ProgressView("Loading…").frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .toolbar { ToolbarItem { PeriodPicker() } }
    }
}

// ─── Website ─────────────────────────────────────────────────

struct WebsiteView: View {
    var body: some View {
        NeedsMarketing { m in
            let w = m.web
            if !w.configured {
                SetupCard.analytics
            } else if let e = w.error {
                ProblemNote(text: e)
            }
            if let site = w.site {
                let start = w.events?.first { $0.name == "start_free_click" }
                LazyVGrid(columns: tileGrid, spacing: 12) {
                    StatTile(title: "Visitors", value: site.current.users.formatted(), detail: "\(site.previous.users.formatted()) in the \(m.days) days before")
                    StatTile(title: "In Australia", value: (w.australia?.current ?? 0).formatted(), detail: "\((w.australia?.previous ?? 0).formatted()) before")
                    StatTile(title: "Pressed Start free", value: (start?.count ?? 0).formatted(), detail: "\((start?.previous ?? 0).formatted()) before")
                    StatTile(title: "Time on the site", value: duration(site.current.avgSeconds), detail: "a visit, \(duration(site.previous.avgSeconds)) before")
                    if let now = w.activeNow { StatTile(title: "On right now", value: "\(now)", detail: "website and app, last 30 minutes") }
                }
                Card(title: "Visitors a day", trailing: AnyView(Link("Open Google Analytics", destination: Config.analyticsHome).font(.caption))) {
                    VisitorsChart(days: w.daily ?? [])
                }
                HStack(alignment: .top, spacing: 12) {
                    Card(title: "Where visits came from") {
                        BarList(items: (w.sources ?? []).filter { $0.sessions > 0 }.prefix(10).map {
                            BarItem(name: $0.name, value: $0.sessions, note: "\($0.previous) before", muted: $0.kind != "found")
                        })
                        Text("Grey rows aren't people finding you: typed-in visits, sign-ins coming back, and testing.").font(.caption).foregroundStyle(.secondary)
                    }
                    Card(title: "Most read pages") {
                        BarList(items: (w.pages ?? []).prefix(10).map { BarItem(name: $0.path == "/" ? "Homepage" : $0.path, value: $0.views, note: "\($0.users) people") })
                    }
                }
                HStack(alignment: .top, spacing: 12) {
                    Card(title: "What people did, website and app") {
                        BarList(items: (w.events ?? []).sorted { $0.count > $1.count }.map { BarItem(name: $0.label, value: $0.count, note: "\($0.previous) before") })
                    }
                    Card(title: "Visits from tagged links") {
                        BarList(items: (w.campaigns ?? []).prefix(10).map { BarItem(name: "\($0.campaign), \($0.source)", value: $0.sessions) },
                                empty: "No visits from tagged links in this time.")
                    }
                }
                HStack(alignment: .top, spacing: 12) {
                    Card(title: "Countries") { BarList(items: (w.countries ?? []).map { BarItem(name: $0.name, value: $0.count, muted: $0.name != "Australia") }) }
                    Card(title: "Devices") { BarList(items: (w.devices ?? []).map { BarItem(name: $0.name.capitalized, value: $0.count) }) }
                    Card(title: "Screens used in the app") { BarList(items: (w.screens ?? []).prefix(8).map { BarItem(name: $0.name, value: $0.count) }) }
                }
                Text("From Google Analytics, full days up to yesterday. Your own visits are counted, because Analytics can't tell them apart. People who block tracking aren't. Visits from overseas are often robots, not pool owners.")
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
    }

    private func duration(_ s: Int) -> String { s >= 60 ? "\(s / 60)m \(s % 60)s" : "\(s)s" }
}

// ─── Social ──────────────────────────────────────────────────

struct SocialView: View {
    private enum Which: String, CaseIterable { case sent = "Sent", waiting = "Scheduled", drafts = "Drafts" }
    private enum Order: String, CaseIterable { case newest = "Newest", seen = "Most seen", liked = "Most reactions" }
    @State private var which = Which.sent
    @State private var order = Order.newest

    private func posts(_ s: SocialNumbers) -> [SocialPost] {
        switch which {
        case .waiting: return s.waiting ?? []
        case .drafts: return s.drafts ?? []
        case .sent:
            let sent = s.posts ?? []
            switch order {
            case .newest: return sent.sorted { $0.date > $1.date }
            case .seen: return sent.sorted { $0.seen > $1.seen }
            case .liked: return sent.sorted { $0.interactions > $1.interactions }
            }
        }
    }

    var body: some View {
        NeedsMarketing { m in
            let s = m.social
            if !s.configured {
                SetupCard.buffer
            } else if let e = s.error {
                ProblemNote(text: e)
            }
            if let w = s.warning { ProblemNote(text: "Buffer left some numbers out: \(w)") }
            if let t = s.totals {
                LazyVGrid(columns: tileGrid, spacing: 12) {
                    StatTile(title: "Times seen", value: t.current.seen.formatted(), detail: "\(t.previous.seen.formatted()) in the \(m.days) days before")
                    StatTile(title: "Reactions and more", value: t.current.interactions.formatted(), detail: "with comments, shares and saves. \(t.previous.interactions.formatted()) before")
                    StatTile(title: "Clicks", value: t.current.clicks.formatted(), detail: "\(t.previous.clicks.formatted()) before")
                    StatTile(title: "Posts sent", value: t.current.posts.formatted(), detail: "\(t.previous.posts.formatted()) before")
                }
                ForEach(m.attention.filter { $0.section == "social" && $0.level != "info" }) { a in
                    AttentionRow(level: a.level, title: a.title, detail: a.detail)
                }
                HStack(alignment: .top, spacing: 12) {
                    ForEach(s.channels ?? []) { ChannelCard(channel: $0) }
                }
                Card(title: "Posts", trailing: AnyView(Link("Open Buffer", destination: Config.bufferHome).font(.caption))) {
                    HStack {
                        Picker("Show", selection: $which) {
                            Text("Sent (\(s.posts?.count ?? 0))").tag(Which.sent)
                            Text("Scheduled (\(s.waiting?.count ?? 0))").tag(Which.waiting)
                            Text("Drafts (\(s.drafts?.count ?? 0))").tag(Which.drafts)
                        }
                        .pickerStyle(.segmented).labelsHidden().fixedSize()
                        Spacer()
                        if which == .sent {
                            Picker("Order", selection: $order) { ForEach(Order.allCases, id: \.self) { Text($0.rawValue).tag($0) } }.fixedSize()
                        }
                    }
                    let list = posts(s)
                    if list.isEmpty { EmptyNote(text: which == .sent ? "No posts sent in this time." : which == .waiting ? "Nothing is scheduled." : "No drafts.") }
                    if which == .sent && !list.isEmpty { PostHeader() }
                    ForEach(list) { p in
                        Divider()
                        PostRow(post: p, compact: false, showNumbers: which == .sent)
                    }
                }
                Text("From Buffer, which collects each post's numbers once a day\(s.updatedAt.map { " (last \(DateFormat.relative($0)))" } ?? "") for its first 30 days. Follower counts aren't in Buffer: open the page or profile to see those.")
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

struct ChannelCard: View {
    let channel: SocialChannel
    var body: some View {
        Card(title: networkName(channel.service), trailing: channel.link.flatMap(URL.init(string:)).map { AnyView(Link("Open \(channel.name)", destination: $0).font(.caption)) }) {
            row("Times seen", channel.current.seen, channel.previous.seen)
            row("Reactions, comments, shares, saves", channel.current.interactions, channel.previous.interactions)
            row("Clicks", channel.current.clicks, channel.previous.clicks)
            if channel.service == "instagram" { row("New followers from posts", channel.current.follows, channel.previous.follows) }
            Divider()
            if channel.disconnected {
                Label("Disconnected from Buffer", systemImage: "xmark.octagon.fill").foregroundStyle(.red)
            } else if channel.waiting == 0 {
                Label("Nothing scheduled", systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange)
            } else {
                Label("\(channel.waiting) scheduled, the last on \(DateFormat.short(channel.lastWaitingAt))", systemImage: "calendar").foregroundStyle(.secondary)
            }
        }
    }
    private func row(_ label: String, _ now: Int, _ before: Int) -> some View {
        HStack {
            Text(label)
            Spacer()
            ChangeLabel(now: now, before: before)
            Text(now.formatted()).monospacedDigit().fontWeight(.semibold).frame(minWidth: 44, alignment: .trailing)
        }
        .accessibilityElement(children: .combine)
    }
}

private let postColumns: [(label: String, width: CGFloat)] = [
    ("Seen", 56), ("Reactions", 66), ("Comments", 68), ("Shares", 50), ("Saves", 46), ("Clicks", 46), ("Visits", 50),
]

struct PostHeader: View {
    var body: some View {
        HStack(spacing: 8) {
            Spacer()
            ForEach(postColumns, id: \.label) { c in
                Text(c.label).font(.caption).foregroundStyle(.secondary).frame(width: c.width, alignment: .trailing)
            }
        }
        .accessibilityHidden(true)
    }
}

struct PostRow: View {
    let post: SocialPost
    let compact: Bool
    var showNumbers = true

    private var line: String {
        let kind = post.kind == "post" ? "" : " \(post.kind)"
        let when = post.at == nil ? "no date yet" : compact
            ? post.date.formatted(.dateTime.day().month())
            : post.date.formatted(.dateTime.weekday().day().month().hour().minute())
        return "\(networkName(post.service))\(kind), \(when)"
    }

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            AsyncImage(url: post.thumbnail.flatMap(URL.init(string:))) { $0.resizable().scaledToFill() } placeholder: {
                Rectangle().fill(Color.secondary.opacity(0.15)).overlay(Image(systemName: "photo").foregroundStyle(.tertiary))
            }
            .frame(width: 44, height: 44)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 2) {
                Text(post.text.isEmpty ? "(no words)" : post.text.replacingOccurrences(of: "\n", with: " ")).lineLimit(compact ? 1 : 2).help(post.text)
                HStack(spacing: 6) {
                    Text(line).font(.caption).foregroundStyle(.secondary)
                    if !compact, let url = post.link.flatMap(URL.init(string:)) { Link("Open", destination: url).font(.caption) }
                }
            }
            Spacer(minLength: 8)
            if showNumbers {
                if !post.hasNumbers {
                    Text("Numbers come within a day").font(.caption).foregroundStyle(.secondary)
                } else if compact {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("\(post.seen.formatted()) seen").monospacedDigit().fontWeight(.medium)
                        Text("\(post.interactions) reactions and more").font(.caption).foregroundStyle(.secondary)
                    }
                } else {
                    let values: [Int?] = [post.seen, post.reactions, post.comments, post.shares, post.saves, post.clicks, post.visits]
                    ForEach(Array(zip(postColumns, values)), id: \.0.label) { c, v in
                        Text(v.map { $0.formatted() } ?? "–").monospacedDigit()
                            .foregroundStyle(v == nil ? .tertiary : .primary)
                            .frame(width: c.width, alignment: .trailing)
                            .help(c.label != "Visits" ? c.label : v == nil ? "This post has no tagged link, so its visits can't be counted" : post.visitsShared ? "Website visits, shared with another post using the same link tag" : "Website visits from this post's link")
                            .accessibilityLabel("\(c.label) \(v.map(String.init) ?? "not counted")")
                    }
                }
            }
        }
    }
}
