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
                .frame(minWidth: 1040, minHeight: 680)
                .task { await state.start() }
        }
        .windowToolbarStyle(.unified)
        .commands {
            CommandGroup(after: .toolbar) {
                Button("Refresh") { Task { await state.refresh() } }
                    .keyboardShortcut("r", modifiers: .command)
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
    case members = "Sign-ups"
    case revenue = "Revenue"
    case emails = "Emails sent"
    case security = "Security"
    case edm = "EDM composer"
    case feedback = "Feedback"
    case ideas = "Ideas"
    var id: String { rawValue }
    var icon: String {
        switch self {
        case .dashboard: return "gauge.with.dots.needle.33percent"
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
}

@MainActor
final class AppState: ObservableObject {
    @Published var pairing: Pairing = .checking
    @Published var overview: Overview?
    @Published var loading = false
    @Published var error: String?
    @Published var section: Section = .dashboard

    func start() async {
        if SelfTest.on {
            pairing = .paired(email: "self-test", device: "self-test")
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
        if case .paired = pairing { await refresh() }
    }

    func checkPairing() async {
        do {
            let me = try await API.call("whoami", as: WhoAmI.self)
            pairing = .paired(email: me.email, device: me.device)
        } catch let e as APIError {
            switch e.code {
            case "PENDING": pairing = .pending
            case "UNKNOWN_DEVICE", "NO_KEY": pairing = .unpaired
            case "REVOKED": pairing = .offline("This Mac's access was turned off. Unpair it in Settings and pair again.")
            default: pairing = .offline(e.message)
            }
        } catch {
            pairing = .offline(error.localizedDescription)
        }
    }

    func confirmPairing(code: String) async {
        error = nil
        do {
            let r = try await API.call("pair_confirm", ["code": code, "key_hash": Keychain.hash(Keychain.deviceKey())], as: PairStatus.self)
            if r.status == "active" { await start() }
        } catch {
            self.error = error.localizedDescription
        }
    }

    func requestPairing() async {
        error = nil
        do {
            let name = Host.current().localizedName ?? "Mac"
            let r = try await API.call("pair_request", ["name": name, "key_hash": Keychain.hash(Keychain.deviceKey())], as: PairStatus.self)
            pairing = r.status == "active" ? .checking : .pending
            if r.status == "active" { await start() }
        } catch {
            self.error = error.localizedDescription
        }
    }

    func refresh() async {
        guard case .paired = pairing else { return }
        loading = true
        defer { loading = false }
        do {
            overview = try await API.call("overview", as: Overview.self)
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func unpair() {
        Keychain.delete()
        overview = nil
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
                        ForEach(Section.allCases) { s in
                            SidebarRow(section: s, selected: state.section == s,
                                       badge: s == .feedback ? (state.overview?.feedbackOpen ?? 0) : 0) {
                                state.section = s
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
                .id(state.section)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .onAppear { SelfTest.log("shown \(state.section.rawValue)") }
        }
        .toolbar {
            ToolbarItem {
                Button { Task { await state.refresh() } } label: {
                    if state.loading { ProgressView().controlSize(.small) } else { Label("Refresh", systemImage: "arrow.clockwise") }
                }
                .help("Refresh (⌘R)")
            }
        }
        .navigationTitle(state.section.rawValue)
        .alert("Something went wrong", isPresented: Binding(get: { state.error != nil }, set: { if !$0 { state.error = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(state.error ?? "") }
    }

    @ViewBuilder private var detail: some View {
        switch state.section {
        case .dashboard: DashboardView()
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
            .background(RoundedRectangle(cornerRadius: 7).fill(selected ? Brand.ocean : Color.clear))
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
