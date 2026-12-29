import SwiftUI
import Charts

let tileGrid = [GridItem(.adaptive(minimum: 145), spacing: 12)]

struct SignupChart: View {
    let days: [DayCount]
    var body: some View {
        let total = days.reduce(0) { $0 + $1.count }
        VStack(alignment: .leading) {
            Chart(days) { d in
                BarMark(x: .value("Day", d.date, unit: .day), y: .value("Sign-ups", d.count))
                    .foregroundStyle(Brand.ocean)
            }
            .chartYAxis { AxisMarks(values: .automatic(desiredCount: 3)) }
            .frame(height: 160)
            Text("\(total) sign-ups in 90 days (guests and your own accounts left out)").font(.caption).foregroundStyle(.secondary)
        }
    }
}

struct SecuritySummary: View {
    let security: SecurityInfo
    var body: some View {
        let errors = security.live.filter { $0.level == "ERROR" }.count
        let warns = security.live.filter { $0.level == "WARN" }.count
        VStack(alignment: .leading, spacing: 6) {
            Label(errors == 0 && warns == 0 ? "Live database check: clean" : "Live check: \(errors) errors, \(warns) warnings",
                  systemImage: errors > 0 ? "xmark.octagon" : warns > 0 ? "exclamationmark.triangle" : "checkmark.shield")
                .foregroundStyle(errors > 0 ? .red : warns > 0 ? .orange : .green)
            if let last = security.runs.first {
                Text("Last run \(DateFormat.relative(last.runAt)) (\(last.source.replacingOccurrences(of: "_", with: " ")))").font(.caption).foregroundStyle(.secondary)
                Text(last.summary).font(.caption).lineLimit(3)
            }
        }
    }
}

// ─── Sign-ups ────────────────────────────────────────────────

struct MembersView: View {
    @State private var search = ""
    @State private var showAll = false
    @State private var sort = [KeyPathComparator(\Member.created, order: .reverse)]

    var body: some View {
        NeedsOverview { o in
            let rows = o.memberList
                .filter { showAll || $0.counts }
                .filter { search.isEmpty || ($0.email ?? "").localizedCaseInsensitiveContains(search) || ($0.postcode ?? "").contains(search) }
                .sorted(using: sort)
            VStack(alignment: .leading, spacing: 0) {
                Card(title: "Sign-ups by day") { SignupChart(days: o.members.signupsByDay) }.pagePadding()
                Table(rows, sortOrder: $sort) {
                    TableColumn("Email") { m in Text(m.email ?? "Guest").textSelection(.enabled).help(m.email ?? "") }
                        .width(min: 170, ideal: 220)
                    TableColumn("Signed up", value: \.created) { m in Text(m.created.formatted(date: .abbreviated, time: .shortened)) }
                        .width(min: 140, ideal: 160)
                    TableColumn("Status") { m in Text(stateLabel(m.state)) }.width(min: 110, ideal: 130)
                    TableColumn("Trial ends", value: \.trialEndsSort) { m in Text(m.trialEnds?.formatted(date: .abbreviated, time: .omitted) ?? "") }
                        .width(min: 90, ideal: 100)
                    TableColumn("Came from") { m in Text(m.cameFrom ?? "").help(m.cameFrom ?? "") }.width(min: 100, ideal: 150)
                    TableColumn("Postcode") { m in Text(m.postcode ?? "") }.width(70)
                    TableColumn("Sign-in") { m in Text(m.provider ?? "") }.width(80)
                    TableColumn("Last seen") { m in Text(m.lastSeen?.formatted(.relative(presentation: .named)) ?? "never") }
                        .width(min: 100, ideal: 120)
                }
            }
            .searchable(text: $search, prompt: "Email or postcode")
            .toolbar { ToolbarItem { Toggle("Show guests and test accounts", isOn: $showAll) } }
            .navigationTitle("Sign-ups (\(rows.count))")
        }
    }
}

// ─── Revenue ─────────────────────────────────────────────────

struct RevenueView: View {
    var body: some View {
        NeedsOverview { o in
            let s = o.stripe
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let e = s.error {
                        Label(e, systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
                    }
                    if s.mode == "test" {
                        Label("Stripe is in test mode, so these are test payments, not real money.", systemImage: "testtube.2")
                            .foregroundStyle(.orange)
                    }
                    LazyVGrid(columns: tileGrid, spacing: 12) {
                        StatTile(title: "Gross, 30 days", value: money(s.gross30, s.currency), detail: "\(s.charges30 ?? 0) payments")
                        StatTile(title: "Net after fees, 30 days", value: money(s.net30, s.currency), detail: "fees \(money(s.fees30, s.currency)) · refunds \(money(s.refunds30, s.currency))")
                        StatTile(title: "Gross, 90 days", value: money(s.gross90, s.currency), detail: "net \(money(s.net90, s.currency))")
                        StatTile(title: "Paying members", value: "\(o.members.paidTotal)", detail: "\(o.members.paidLifetime) founding · \(o.members.paidAnnual) annual · \(o.members.churned) cancelled")
                    }
                    if let months = s.byMonth, !months.isEmpty {
                        Card(title: "Net by month") {
                            Chart(months) { m in
                                BarMark(x: .value("Month", m.month), y: .value("Net", Double(m.net) / 100))
                                    .foregroundStyle(Brand.ocean)
                            }
                            .frame(height: 180)
                        }
                    }
                    Card(title: "Recent payments", trailing: AnyView(Link("Stripe dashboard", destination: Config.stripeDashboard).font(.caption))) {
                        if (s.recentCharges ?? []).isEmpty { EmptyNote(text: "No payments yet.") }
                        ForEach(s.recentCharges ?? []) { c in
                            HStack {
                                Text(c.email ?? c.description ?? c.id).lineLimit(1)
                                Spacer()
                                if c.refunded { LevelBadge(level: "REFUNDED") }
                                LevelBadge(level: c.status.uppercased())
                                Text(money(c.amount, c.currency)).monospacedDigit().frame(width: 90, alignment: .trailing)
                                Text(DateFormat.short(c.created)).font(.caption).foregroundStyle(.secondary).frame(width: 150, alignment: .trailing)
                            }
                            Divider()
                        }
                    }
                }
                .pagePadding()
            }
            .navigationTitle("Revenue")
        }
    }
}

// ─── Emails sent ─────────────────────────────────────────────

struct EmailsView: View {
    var body: some View {
        NeedsOverview { o in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    LazyVGrid(columns: tileGrid, spacing: 12) {
                        StatTile(title: "Sent, 7 days", value: "\(o.email.sent7Days)")
                        StatTile(title: "Sent, 30 days", value: "\(o.email.sent30Days)")
                        StatTile(title: "Sent, 90 days", value: "\(o.email.sent90Days)")
                        StatTile(title: "Failed, 30 days", value: "\(o.email.failed30Days)", tint: o.email.failed30Days > 0 ? .red : Brand.ocean)
                    }
                    Card(title: "By email type, 90 days") {
                        Grid(alignment: .leading, horizontalSpacing: 24, verticalSpacing: 6) {
                            GridRow { Text("Type").bold(); Text("Sent").bold(); Text("Held/skipped").bold(); Text("Failed").bold() }
                            ForEach(o.email.byKind) { k in
                                GridRow { Text(k.kind); Text("\(k.sent)"); Text("\(k.skipped)"); Text("\(k.failed)").foregroundStyle(k.failed > 0 ? .red : .primary) }
                            }
                        }
                        Text("\"Held\" means the send was stopped on purpose, usually by the email allowlist before launch.").font(.caption).foregroundStyle(.secondary)
                    }
                    Card(title: "Recent sends (app records)") {
                        ForEach(o.email.recent) { r in
                            HStack {
                                LevelBadge(level: r.status.uppercased())
                                Text(r.kind).frame(width: 150, alignment: .leading)
                                Text(r.toEmail ?? "").lineLimit(1)
                                Spacer()
                                if let e = r.error { Text(e).font(.caption).foregroundStyle(.red).lineLimit(1) }
                                Text(DateFormat.short(r.createdAt)).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                    Card(title: "Resend delivery log", trailing: AnyView(Link("Resend dashboard", destination: Config.resendDashboard).font(.caption))) {
                        if let e = o.resend.error { Text(e).font(.callout).foregroundStyle(.secondary) }
                        ForEach(o.resend.emails.prefix(50)) { e in
                            HStack {
                                if let ev = e.lastEvent { LevelBadge(level: ev.uppercased()) }
                                Text(e.subject ?? "").lineLimit(1)
                                Spacer()
                                Text(e.to ?? "").font(.caption).lineLimit(1)
                                Text(DateFormat.short(e.createdAt)).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                .pagePadding()
            }
            .navigationTitle("Emails sent")
        }
    }
}

// ─── Security ────────────────────────────────────────────────

struct SecurityView: View {
    @EnvironmentObject var state: AppState
    @State private var running = false

    var body: some View {
        NeedsOverview { o in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Card(title: "Live database check", trailing: AnyView(
                        Button(running ? "Running…" : "Run and save now") {
                            Task {
                                running = true
                                do { _ = try await API.call("security_run", as: SecurityRunResult.self); await state.refresh() }
                                catch { state.error = error.localizedDescription }
                                running = false
                            }
                        }.disabled(running)
                    )) {
                        Text("Checks the database directly: tables without row level security, security-definer functions without a fixed search path, and views that run with their owner's rights.")
                            .font(.caption).foregroundStyle(.secondary)
                        FindingsList(findings: o.security.live)
                    }
                    Card(title: "Saved runs", trailing: AnyView(Link("Supabase advisors", destination: Config.supabaseDashboard.appendingPathComponent("advisors/security")).font(.caption))) {
                        Text("The monthly security re-check and each \"Run and save\" are kept here.").font(.caption).foregroundStyle(.secondary)
                        if o.security.runs.isEmpty { EmptyNote(text: "No saved runs yet.") }
                        ForEach(o.security.runs) { r in
                            DisclosureGroup {
                                FindingsList(findings: r.findings).padding(.leading, 8)
                            } label: {
                                HStack {
                                    LevelBadge(level: r.errors > 0 ? "ERROR" : r.warnings > 0 ? "WARN" : "OK")
                                    VStack(alignment: .leading) {
                                        Text(r.summary).lineLimit(2)
                                        Text("\(DateFormat.short(r.runAt)) · \(r.source.replacingOccurrences(of: "_", with: " "))").font(.caption).foregroundStyle(.secondary)
                                    }
                                }
                            }
                        }
                    }
                }
                .pagePadding()
            }
            .navigationTitle("Security")
        }
    }
}

struct FindingsList: View {
    let findings: [Finding]
    var body: some View {
        if findings.isEmpty {
            Label("No findings", systemImage: "checkmark.shield").foregroundStyle(.green)
        } else {
            ForEach(findings) { f in
                HStack(alignment: .top) {
                    LevelBadge(level: f.level)
                    Text(f.detail).font(.callout).textSelection(.enabled)
                }
            }
        }
    }
}
