import SwiftUI
import AppKit

@main
struct YPMAdminApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) var delegate
    @StateObject private var state = AppState()

    var body: some Scene {
        WindowGroup("Your Pool Mate Admin") {
            RootView()
                .environmentObject(state)
                .frame(minWidth: 1040, minHeight: SelfTest.height ?? 680)
                .task { await state.start() }
        }
        .windowToolbarStyle(.unified)
        .commands {
            CommandGroup(after: .toolbar) {
                Button("Refresh") { Task { await state.refresh(fresh: true) } }
                    .keyboardShortcut("r", modifiers: .command)
            }
            CommandMenu("Go") {
                // Ten number keys, so a screen added later has a menu item and no shortcut.
                ForEach(Array(Section.allCases.enumerated()), id: \.element) { i, s in
                    Button(s.rawValue) { state.section = s }
                        .keyboardShortcut(i < 10 ? KeyboardShortcut(KeyEquivalent(Character("\((i + 1) % 10)")), modifiers: .command) : nil)
                }
            }
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        // Launched as a bare executable (swift run) there is no bundle; make it a normal app.
        NSApp.setActivationPolicy(.regular)
        NSApp.activate(ignoringOtherApps: true)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

enum Section: String, CaseIterable, Identifiable {
    case dashboard = "Dashboard"
    case website = "Website"
    case social = "Social"
    case members = "Sign-ups"
    case revenue = "Revenue"
    case edm = "EDM composer"
    case emails = "Emails sent"
    case feedback = "Feedback"
    case ideas = "Ideas"
    case security = "Security"
    case ads = "Ads" // last, so the other screens keep their number keys
    var id: String { rawValue }

    static let groups: [(title: String?, items: [Section])] = [
        (nil, [.dashboard]),
        ("Growth", [.website, .social, .ads, .members, .revenue]),
        ("Members", [.edm, .emails, .feedback]),
        ("Back office", [.ideas, .security]),
    ]
    /// The name the back end uses.
    var key: String { String(describing: self) }
    var icon: String {
        switch self {
        case .dashboard: return "gauge.with.dots.needle.33percent"
        case .website: return "globe"
        case .social: return "hand.thumbsup"
        case .ads: return "megaphone"
        case .members: return "person.2"
        case .revenue: return "dollarsign.circle"
        case .emails: return "envelope"
        case .security: return "lock.shield"
        case .edm: return "square.and.pencil"
        case .feedback: return "bubble.left.and.text.bubble.right"
        case .ideas: return "lightbulb"
        }
    }
}

enum Pairing: Equatable {
    case checking
    case unpaired
    case pending
    case paired(email: String, device: String)
    case offline(String)
    /// This Mac has a key, but it can't be read or was turned off.
    case locked(String)
}

@MainActor
final class AppState: ObservableObject {
    @Published var pairing: Pairing = .checking
    @Published var overview: Overview?
    @Published var loading = false
    @Published var error: String?
    @Published var section: Section = .dashboard
    @Published var marketing: Marketing?
    @Published var marketingLoading = false
    @Published var marketingError: String?
    /// Days covered by the website, social and ad numbers.
    @Published var days: Int = {
        let saved = UserDefaults.standard.integer(forKey: "days")
        return [7, 28, 90].contains(saved) ? saved : 28
    }() {
        didSet {
            guard days != oldValue else { return }
            UserDefaults.standard.set(days, forKey: "days")
            Task { await loadMarketing() }
        }
    }
    private var timer: Task<Void, Never>?

    func start() async {
        if SelfTest.on {
            if SelfTest.dark { NSApp.appearance = NSAppearance(named: .darkAqua) }
            pairing = .paired(email: "self-test", device: "self-test")
            await refresh()
            error = nil
            for s in Section.allCases {
                try? await Task.sleep(nanoseconds: 600_000_000)
                SelfTest.log("click \(s.rawValue)")
                section = s
                try? await Task.sleep(nanoseconds: 700_000_000)
                SelfTest.snapshot(s.rawValue)
            }
            try? await Task.sleep(nanoseconds: 800_000_000)
            SelfTest.log("done")
            NSApp.terminate(nil)
            return
        }
        await checkPairing()
        if case .paired = pairing { await refresh(); keepFresh() }
    }

    /// Left open on a desk, the numbers keep up by themselves. Website and
    /// social change slowly and Buffer limits requests, so those go easy.
    private func keepFresh() {
        timer?.cancel()
        timer = Task { [weak self] in
            var turns = 0
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(15 * 60))
                guard let self, !Task.isCancelled, case .paired = self.pairing else { return }
                turns += 1
                await self.loadOverview(quietly: true)
                if turns % 12 == 0 { await self.loadMarketing() }
            }
        }
    }

    func checkPairing() async {
        do {
            let me = try await API.call("whoami", as: WhoAmI.self)
            pairing = .paired(email: me.email, device: me.device)
        } catch let e as APIError {
            switch e.code {
            case "PENDING": pairing = .pending
            case "UNKNOWN_DEVICE", "NO_KEY": pairing = .unpaired
            case "REVOKED": pairing = .locked("This Mac's access was turned off. Pair it again to get back in.")
            case Keychain.blockedCode: pairing = .locked(e.message)
            default: pairing = .offline(e.message)
            }
        } catch {
            pairing = .offline(error.localizedDescription)
        }
    }

    func confirmPairing(code: String) async {
        error = nil
        do {
            let r = try await API.call("pair_confirm", ["code": code, "key_hash": Keychain.hash(try Keychain.deviceKey())], as: PairStatus.self)
            if r.status == "active" { await start() }
        } catch {
            self.error = error.localizedDescription
        }
    }

    func requestPairing() async {
        error = nil
        do {
            let name = Host.current().localizedName ?? "Mac"
            let r = try await API.call("pair_request", ["name": name, "key_hash": Keychain.hash(try Keychain.deviceKey())], as: PairStatus.self)
            pairing = r.status == "active" ? .checking : .pending
            if r.status == "active" { await start() }
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// `fresh` skips the server's 15-minute memory of website and social numbers.
    func refresh(fresh: Bool = false) async {
        async let a: Void = loadOverview()
        async let b: Void = loadMarketing(fresh: fresh)
        _ = await (a, b)
    }

    private func loadOverview(quietly: Bool = false) async {
        guard case .paired = pairing, !loading else { return }
        loading = true
        defer { loading = false }
        do {
            overview = try await API.call("overview", as: Overview.self)
            error = nil
        } catch {
            if lostPairing(error) { return }
            if !quietly { self.error = error.localizedDescription }
        }
    }

    func loadMarketing(fresh: Bool = false) async {
        guard case .paired = pairing else { return }
        let wanted = days
        marketingLoading = true
        do {
            let m = try await API.call("marketing", ["days": wanted, "fresh": fresh], as: Marketing.self)
            guard wanted == days else { return } // the period changed while this was on its way
            marketing = m
            marketingError = nil
        } catch {
            if lostPairing(error) { marketingLoading = false; return }
            guard wanted == days else { return }
            marketingError = (error as? APIError)?.code == "UNKNOWN_ACTION"
                ? "The back end hasn't been updated yet, so there are no website or social numbers to show."
                : error.localizedDescription
        }
        marketingLoading = false
    }

    /// The server no longer knows this Mac: go back to the pairing screen
    /// rather than sit on old numbers.
    private func lostPairing(_ error: Error) -> Bool {
        guard let code = (error as? APIError)?.code, ["UNKNOWN_DEVICE", "NO_KEY"].contains(code) else { return false }
        timer?.cancel()
        pairing = .unpaired
        return true
    }

    func unpair() {
        Keychain.delete()
        error = nil
        timer?.cancel()
        overview = nil
        marketing = nil
        pairing = .unpaired
    }
}

struct RootView: View {
    @EnvironmentObject var state: AppState

    var body: some View {
        switch state.pairing {
        case .paired:
            MainView()
        case .checking:
            ProgressView("Connecting…").frame(maxWidth: .infinity, maxHeight: .infinity)
        default:
            PairingView()
        }
    }
}

struct MainView: View {
    @EnvironmentObject var state: AppState

    var body: some View {
        // A plain sidebar of buttons beside the chosen screen. (The system
        // split view highlighted rows but did not always swap the screen.)
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 2) {
                        ForEach(Section.groups, id: \.items) { group in
                            if let title = group.title {
                                Text(title).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                                    .padding(.horizontal, 10).padding(.top, 14).padding(.bottom, 2)
                                    .accessibilityAddTraits(.isHeader)
                            }
                            ForEach(group.items) { s in
                                SidebarRow(section: s, selected: state.section == s, badge: badge(s)) { state.section = s }
                            }
                        }
                    }
                    .padding(.horizontal, 10)
                    .padding(.top, 12)
                }
                Divider()
                SidebarFooter()
            }
            .frame(width: 220)
            .background(.regularMaterial)

            Divider()

            detail
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .onAppear { SelfTest.log("shown \(state.section.rawValue)") }
                .id(state.section)
        }
        .toolbar {
            ToolbarItem {
                Button { Task { await state.refresh(fresh: true) } } label: {
                    if state.loading || state.marketingLoading { ProgressView().controlSize(.small) } else { Label("Refresh", systemImage: "arrow.clockwise") }
                }
                .help("Refresh (⌘R)")
            }
        }
        .navigationTitle(state.section.rawValue)
        .alert("Something went wrong", isPresented: Binding(get: { state.error != nil }, set: { if !$0 { state.error = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(state.error ?? "") }
    }

    private func badge(_ s: Section) -> Int {
        switch s {
        case .feedback: return state.overview?.feedbackOpen ?? 0
        case .website, .social, .ads:
            return state.marketing?.attention.filter { $0.level != "info" && $0.section == s.key }.count ?? 0
        default: return 0
        }
    }

    @ViewBuilder private var detail: some View {
        switch state.section {
        case .dashboard: DashboardView()
        case .website: WebsiteView()
        case .social: SocialView()
        case .ads: AdsView()
        case .members: MembersView()
        case .revenue: RevenueView()
        case .emails: EmailsView()
        case .security: SecurityView()
        case .edm: EdmView()
        case .feedback: FeedbackView()
        case .ideas: IdeasView()
        }
    }
}

struct SidebarRow: View {
    let section: Section
    let selected: Bool
    let badge: Int
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: section.icon).frame(width: 20)
                Text(section.rawValue)
                Spacer()
                if badge > 0 {
                    Text("\(badge)").font(.caption.weight(.semibold))
                        .padding(.horizontal, 7).padding(.vertical, 2)
                        .background(Capsule().fill(selected ? Color.white.opacity(0.25) : Color.secondary.opacity(0.2)))
                }
            }
            .padding(.horizontal, 10)
            .frame(height: 34)
            .contentShape(Rectangle())
            .foregroundStyle(selected ? Color.white : Color.primary)
            .background(RoundedRectangle(cornerRadius: 7).fill(selected ? Brand.oceanFill : Color.clear))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(section.rawValue)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// Launch with YPM_SELFTEST_LOG=<file> to click through every screen without
/// signing in or calling the server, logging each screen that appears.
enum SelfTest {
    static let logPath = ProcessInfo.processInfo.environment["YPM_SELFTEST_LOG"]
    static var on: Bool { logPath != nil }
    /// Taller than the screen, so a picture shows a whole page.
    static let height = ProcessInfo.processInfo.environment["YPM_SELFTEST_HEIGHT"].flatMap(Double.init).map { CGFloat($0) }
    static let dark = ProcessInfo.processInfo.environment["YPM_SELFTEST_DARK"] != nil
    /// Made-up numbers to draw the screens with: YPM_SELFTEST_DATA=<folder of action.json files>.
    static func sample(_ action: String) -> Data? {
        ProcessInfo.processInfo.environment["YPM_SELFTEST_DATA"].flatMap { FileManager.default.contents(atPath: "\($0)/\(action).json") }
    }
    @MainActor static func snapshot(_ name: String) {
        guard let path = logPath, let view = NSApp.windows.first(where: { $0.isVisible })?.contentView,
              let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { return }
        view.cacheDisplay(in: view.bounds, to: rep)
        let file = (path as NSString).deletingLastPathComponent + "/shot-" + name.replacingOccurrences(of: " ", with: "_") + ".png"
        try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: file))
    }
    static func log(_ line: String) {
        guard let path = logPath else { return }
        let data = Data((line + "\n").utf8)
        if let h = FileHandle(forWritingAtPath: path) { h.seekToEndOfFile(); h.write(data); try? h.close() }
        else { FileManager.default.createFile(atPath: path, contents: data) }
    }
}

struct SidebarFooter: View {
    @EnvironmentObject var state: AppState
    @State private var confirmUnpair = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if case let .paired(email, device) = state.pairing {
                Text(email).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                Text(device).font(.caption2).foregroundStyle(.tertiary).lineLimit(1)
            }
            if let g = state.overview?.generatedAt {
                Text("Updated \(DateFormat.relative(g))").font(.caption2).foregroundStyle(.tertiary)
            }
            Button("Unpair this Mac") { confirmUnpair = true }
                .buttonStyle(.link).font(.caption2)
                .confirmationDialog("Unpair this Mac?", isPresented: $confirmUnpair) {
                    Button("Unpair", role: .destructive) { state.unpair() }
                } message: { Text("The key is removed from this Mac's Keychain. You'll need a new emailed code to pair it again.") }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
