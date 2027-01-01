import SwiftUI

/// The front page: one thing to do, the road from a post to a payment, then
/// what needs a look.
struct DashboardView: View {
    @EnvironmentObject var state: AppState

    var body: some View {
        NeedsOverview { o in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let m = state.marketing {
                        NextStepCard(text: m.nextStep)
                        PathCard(marketing: m)
                    } else if let e = state.marketingError {
                        ProblemNote(text: e)
                    } else {
                        HStack { ProgressView().controlSize(.small); Text("Loading website, social and ad numbers…").foregroundStyle(.secondary) }
                            .frame(maxWidth: .infinity).padding()
                    }

                    LazyVGrid(columns: tileGrid, spacing: 12) {
                        StatTile(title: "Members", value: "\(o.members.total)", detail: "\(o.members.last7Days) this week · \(o.members.last30Days) in 30 days")
                        StatTile(title: "In trial", value: "\(o.members.activeTrials)", detail: "\(o.members.trialsEndedUnpaid) ended without paying")
                        StatTile(title: "Paying", value: "\(o.members.paidTotal)", detail: "\(o.members.paidLifetime) founding · \(o.members.paidAnnual) annual" + ((o.members.givenFree ?? 0) > 0 ? " · \(o.members.givenFree ?? 0) free" : ""))
                        StatTile(title: "Revenue, 30 days", value: money(o.stripe.gross30, o.stripe.currency), detail: o.stripe.error ?? (o.stripe.mode == "live" ? "\(money(o.stripe.net30, o.stripe.currency)) after fees" : "Stripe is in \(o.stripe.mode) mode"))
                        StatTile(title: "Water tests, 30 days", value: "\(o.usage.tests30Days)", detail: "from \(o.usage.activeTesters30Days) members · \(o.usage.tests7Days) this week")
                    }

                    HStack(alignment: .top, spacing: 12) {
                        NeedsALook(overview: o, attention: state.marketing?.attention ?? [])
                        TrialsEnding(members: o.memberList)
                    }

                    if let m = state.marketing, m.web.daily != nil || !(m.social.posts ?? []).isEmpty {
                        HStack(alignment: .top, spacing: 12) {
                            if let daily = m.web.daily {
                                Card(title: "Website visitors a day", trailing: AnyView(OpenButton(section: .website))) {
                                    VisitorsChart(days: daily)
                                }
                            }
                            if let posts = m.social.posts, !posts.isEmpty {
                                Card(title: "Best posts", trailing: AnyView(OpenButton(section: .social))) {
                                    ForEach(posts.sorted { ($0.seen, $0.interactions) > ($1.seen, $1.interactions) }.prefix(4)) { PostRow(post: $0, compact: true) }
                                }
                            }
                        }
                    }

                    if let m = state.marketing, let ads = m.ads, !(ads.ads ?? []).isEmpty {
                        AdsCard(ads: ads, days: m.days)
                    }

                    HStack(alignment: .top, spacing: 12) {
                        Card(title: "Sign-ups, last 90 days", trailing: AnyView(OpenButton(section: .members))) { SignupChart(days: o.members.signupsByDay) }
                        Card(title: "Newest members", trailing: AnyView(OpenButton(section: .members))) {
                            let newest = o.memberList.filter(\.counts).prefix(6)
                            if newest.isEmpty { EmptyNote(text: "Nobody yet.") }
                            ForEach(newest) { m in
                                HStack {
                                    VStack(alignment: .leading, spacing: 1) {
                                        Text(m.email ?? "").lineLimit(1)
                                        if let from = m.cameFrom { Text(from).font(.caption).foregroundStyle(.secondary).lineLimit(1) }
                                    }
                                    Spacer()
                                    Text(stateLabel(m.state)).font(.caption).foregroundStyle(.secondary)
                                    Text(m.created.formatted(.dateTime.day().month())).font(.caption).foregroundStyle(.secondary).frame(width: 50, alignment: .trailing)
                                }
                            }
                        }
                    }

                    Card(title: "Product use, 30 days") {
                        LabeledContent("Ask Mate questions", value: "\(o.usage.askMateQuestions30Days)")
                        LabeledContent("Strip and printout reads", value: "\(o.usage.stripReads30Days)")
                        LabeledContent("Pools set up, all time", value: "\(o.usage.pools)")
                        LabeledContent("Emails sent", value: o.email.failed30Days > 0 ? "\(o.email.sent30Days), and \(o.email.failed30Days) failed" : "\(o.email.sent30Days)")
                        LabeledContent("Guest accounts", value: "\(o.members.anonymous)")
                        if let own = o.members.leftOut, own > 0 {
                            Text("\(own) accounts are left out of every number here: your own, and any that never confirmed their email.")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
                .pagePadding()
            }
            .toolbar { ToolbarItem { PeriodPicker() } }
        }
    }
}

struct NextStepCard: View {
    let text: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Do this week").font(.subheadline.weight(.semibold)).foregroundStyle(Brand.sun)
            Text(text).font(.title3.weight(.semibold)).foregroundStyle(.white).fixedSize(horizontal: false, vertical: true)
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Brand.depth, in: RoundedRectangle(cornerRadius: 12))
        .accessibilityElement(children: .combine)
    }
}

/// Six counts side by side. They come from different places and aren't the
/// same people followed through, so no conversion rates between them.
struct PathCard: View {
    @EnvironmentObject var state: AppState
    let marketing: Marketing

    var body: some View {
        Card(title: "From a post to a payment, last \(marketing.days) days") {
            HStack(alignment: .top, spacing: 0) {
                ForEach(Array(marketing.path.enumerated()), id: \.element.id) { i, step in
                    if i > 0 {
                        Image(systemName: "chevron.right").foregroundStyle(.tertiary).padding(.top, 14).accessibilityHidden(true)
                    }
                    VStack(spacing: 4) {
                        if let v = step.value {
                            Text(v.formatted()).font(.system(size: 28, weight: .bold)).monospacedDigit().foregroundStyle(Brand.ocean)
                                .lineLimit(1).minimumScaleFactor(0.6)
                            Text(step.label).font(.callout)
                            if let p = step.previous { ChangeLabel(now: v, before: p) }
                        } else {
                            Text("–").font(.system(size: 28, weight: .bold)).foregroundStyle(.tertiary)
                            Text(step.label).font(.callout)
                            Button("Connect") { state.section = step.key == "seen" ? .social : .website }.buttonStyle(.link).font(.caption)
                        }
                    }
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: step.value == nil ? .contain : .combine)
                }
            }
            Text("Full days up to yesterday. Saved a test and Paid count the people who joined in this time.")
                .font(.caption).foregroundStyle(.secondary)
        }
    }
}

struct NeedsALook: View {
    @EnvironmentObject var state: AppState
    let overview: Overview
    let attention: [Attention]

    var body: some View {
        Card(title: "Needs a look") {
            if attention.isEmpty && overview.problems.isEmpty && overview.feedbackOpen == 0 {
                Label("Nothing needs you right now", systemImage: "checkmark.circle").foregroundStyle(.green)
            }
            ForEach(overview.problems.prefix(5)) { p in
                AttentionRow(level: "error", title: p.what, detail: p.detail ?? "", when: p.when)
            }
            rows(attention.filter { $0.level != "info" })
            if overview.feedbackOpen > 0 {
                AttentionRow(level: "info", title: "\(overview.feedbackOpen) feedback \(overview.feedbackOpen == 1 ? "note" : "notes") to answer", detail: "New or in progress.") { state.section = .feedback }
            }
            rows(attention.filter { $0.level == "info" })
        }
    }
}

extension NeedsALook {
    private func rows(_ list: [Attention]) -> some View {
        ForEach(list) { a in
            AttentionRow(level: a.level, title: a.title, detail: a.detail) { state.section = Section.allCases.first { $0.key == a.section } ?? .social }
        }
    }
}

struct AttentionRow: View {
    let level: String
    let title: String
    let detail: String
    var when: String? = nil
    var open: (() -> Void)? = nil

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: level == "error" ? "xmark.octagon.fill" : level == "warn" ? "exclamationmark.triangle.fill" : "info.circle")
                .foregroundStyle(level == "error" ? .red : level == "warn" ? .orange : .secondary)
                .accessibilityLabel(level == "error" ? "Problem" : level == "warn" ? "Warning" : "Note")
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.callout.weight(.medium))
                if !detail.isEmpty { Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(3) }
                if let when { Text(DateFormat.relative(when)).font(.caption).foregroundStyle(.secondary) }
            }
            Spacer(minLength: 8)
            if let open { Button("Open", action: open).buttonStyle(.link).font(.caption) }
        }
    }
}

/// People worth a short personal note.
struct TrialsEnding: View {
    let members: [Member]

    var body: some View {
        let soon = members
            .filter { m in m.counts && m.trialEnds.map { $0 < Date.now.addingTimeInterval(7 * 86_400) } == true }
            .sorted { $0.trialEndsSort < $1.trialEndsSort }
        Card(title: "Trials ending in 7 days") {
            if soon.isEmpty { Text("None this week.").foregroundStyle(.secondary) }
            ForEach(soon.prefix(8)) { m in
                HStack {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(m.firstName ?? m.email ?? "").lineLimit(1)
                        if m.firstName != nil { Text(m.email ?? "").font(.caption).foregroundStyle(.secondary).lineLimit(1) }
                    }
                    Spacer()
                    Text(m.trialEnds?.formatted(.relative(presentation: .named)) ?? "").font(.caption).foregroundStyle(.secondary)
                    if let e = m.email, let url = URL(string: "mailto:\(e)") {
                        Link("Email", destination: url).font(.caption)
                    }
                }
            }
        }
    }
}
