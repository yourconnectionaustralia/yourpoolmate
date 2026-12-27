import SwiftUI

private let audiences: [(id: String, label: String)] = [
    ("me", "Just me (test send)"),
    ("all_members", "All members"),
    ("trial", "Members in their trial"),
    ("paid", "Paying members"),
    ("trial_ended_unpaid", "Trial ended, not paying"),
]

@MainActor
final class EdmModel: ObservableObject {
    @Published var campaigns: [Campaign] = []
    @Published var currentId: String?
    @Published var prompt = ""
    @Published var draft = EdmDraft()
    @Published var previewHTML = ""
    @Published var status = "draft"
    @Published var busy: String?
    @Published var error: String?
    @Published var audience = "me"
    @Published var audienceInfo: AudienceInfo?
    @Published var notice: String?
    @Published var dirty = false

    func load() async {
        do { campaigns = try await API.call("edm_list", as: CampaignList.self).campaigns }
        catch { self.error = error.localizedDescription }
    }

    func newDraft() {
        currentId = nil; prompt = ""; draft = EdmDraft(); previewHTML = ""; status = "draft"; notice = nil; dirty = false
    }

    func open(_ c: Campaign) {
        currentId = c.id; prompt = c.prompt; draft = c.draft ?? EdmDraft(); status = c.status; notice = nil; dirty = false
        Task { await savePreview(force: true) }
    }

    func generate(revise: Bool) async {
        busy = revise ? "Claude is revising the draft…" : "Claude is writing the email…"
        defer { busy = nil }
        var params: [String: Any] = ["prompt": prompt]
        if let id = currentId { params["id"] = id }
        if revise { params["current"] = API.object(draft) }
        do {
            let r = try await API.call("edm_generate", params, as: EdmResult.self)
            currentId = r.id; draft = r.draft; previewHTML = r.preview.html; status = "draft"; dirty = false
            await load()
        } catch { self.error = error.localizedDescription }
    }

    func savePreview(force: Bool = false) async {
        guard let id = currentId, dirty || force else { return }
        busy = "Updating preview…"
        defer { busy = nil }
        do {
            let r = try await API.call("edm_save", ["id": id, "draft": API.object(draft)], as: EdmResult.self)
            previewHTML = r.preview.html; dirty = false
            await load()
        } catch { self.error = error.localizedDescription }
    }

    func checkAudience() async {
        audienceInfo = nil
        do { audienceInfo = try await API.call("edm_audience", ["audience": audience], as: AudienceInfo.self) }
        catch { self.error = error.localizedDescription }
    }

    func send() async {
        guard let id = currentId, let info = audienceInfo else { return }
        await savePreview()
        busy = audience == "me" ? "Sending a test to you…" : "Sending to \(info.count) people…"
        defer { busy = nil }
        do {
            let r = try await API.call("edm_send", ["id": id, "audience": audience, "confirm_count": info.count], as: SendResult.self)
            notice = r.test
                ? (r.sent == 1 ? "Test sent to yourconnectionaustralia@gmail.com." : "Test failed: \(r.error ?? "unknown error")")
                : "Sent to \(r.sent) people\(r.failed > 0 ? ", \(r.failed) failed (\(r.error ?? ""))" : "")."
            await load()
            if let c = campaigns.first(where: { $0.id == id }) { status = c.status }
        } catch { self.error = error.localizedDescription }
    }

    func delete(_ c: Campaign) async {
        do { _ = try await API.call("edm_delete", ["id": c.id], as: OK.self); if currentId == c.id { newDraft() }; await load() }
        catch { self.error = error.localizedDescription }
    }
}

struct EdmView: View {
    @StateObject private var m = EdmModel()
    @State private var confirmSend = false

    var locked: Bool { m.status == "sent" || m.status == "sending" }

    var body: some View {
        HSplitView {
            // Left: past drafts and sends
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text("Emails").font(.headline)
                    Spacer()
                    Button { m.newDraft() } label: { Label("New", systemImage: "plus") }
                }.padding(12)
                List(m.campaigns, selection: Binding(get: { m.currentId }, set: { id in
                    if let c = m.campaigns.first(where: { $0.id == id }) { m.open(c) }
                })) { c in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(c.subject.isEmpty ? "(untitled)" : c.subject).lineLimit(2)
                        HStack {
                            LevelBadge(level: c.status == "sent" ? "SENT" : c.status.replacingOccurrences(of: "_", with: " ").uppercased())
                            if c.status == "sent" { Text("\(c.sentCount) sent").font(.caption2).foregroundStyle(.secondary) }
                            Text(DateFormat.relative(c.updatedAt)).font(.caption2).foregroundStyle(.tertiary)
                        }
                    }
                    .tag(c.id)
                    .contextMenu {
                        if c.status != "sent" && c.status != "sending" {
                            Button("Delete draft", role: .destructive) { Task { await m.delete(c) } }
                        }
                    }
                }
            }
            .frame(minWidth: 200, idealWidth: 230, maxWidth: 300)

            // Middle: prompt + editable draft
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text("What should this email say?").font(.headline)
                    TextEditor(text: $m.prompt)
                        .font(.body)
                        .frame(minHeight: 90)
                        .overlay(RoundedRectangle(cornerRadius: 6).stroke(.quaternary))
                        .disabled(locked)
                    Text("e.g. \"Summer kick-off: remind members to test weekly as it warms up, mention the warranty record, button to open the app.\"")
                        .font(.caption).foregroundStyle(.secondary)
                    HStack {
                        Button(m.currentId == nil ? "Write it with Claude" : "Rewrite from prompt") { Task { await m.generate(revise: false) } }
                            .keyboardShortcut(.return, modifiers: .command)
                            .disabled(m.prompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || m.busy != nil || locked)
                        if m.currentId != nil {
                            Button("Revise current draft") { Task { await m.generate(revise: true) } }
                                .disabled(m.prompt.isEmpty || m.busy != nil || locked)
                                .help("Claude edits the draft below using the prompt as instructions")
                        }
                    }
                    if m.currentId != nil { DraftEditor(m: m, locked: locked) }
                }
                .pagePadding()
            }
            .frame(minWidth: 380, idealWidth: 440)

            // Right: preview + send
            VStack(spacing: 0) {
                if m.previewHTML.isEmpty {
                    EmptyNote(text: "The email preview shows here.").frame(maxHeight: .infinity)
                } else {
                    HTMLPreview(html: m.previewHTML)
                }
                Divider()
                SendBar(m: m, locked: locked, confirmSend: $confirmSend)
            }
            .frame(minWidth: 380)
        }
        .overlay(alignment: .top) {
            if let b = m.busy {
                HStack { ProgressView().controlSize(.small); Text(b) }
                    .padding(10).background(.regularMaterial, in: Capsule()).padding(.top, 8)
            }
        }
        .alert("EDM", isPresented: Binding(get: { m.error != nil }, set: { if !$0 { m.error = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(m.error ?? "") }
        .task { await m.load() }
        .navigationTitle("EDM composer")
    }
}

struct DraftEditor: View {
    @ObservedObject var m: EdmModel
    let locked: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Divider()
            HStack {
                Text("Draft").font(.headline)
                Spacer()
                Button("Update preview") { Task { await m.savePreview() } }.disabled(!m.dirty || locked)
            }
            Group {
                TextField("Subject", text: bind(\.subject))
                TextField("Preview text (shows in the inbox)", text: bind(\.preheader))
                TextField("Label above the headline", text: bind(\.eyebrow))
                HStack {
                    TextField("Headline start", text: bind(\.headline.before))
                    TextField("Yellow words", text: bind(\.headline.accent))
                    TextField("Headline end", text: bind(\.headline.after))
                }
            }
            .textFieldStyle(.roundedBorder)
            .disabled(locked)

            ForEach($m.draft.blocks) { $b in
                BlockEditor(block: $b, locked: locked, onChange: { m.dirty = true }) {
                    m.draft.blocks.removeAll { $0.id == b.id }; m.dirty = true
                }
            }
            if !locked {
                Menu("Add a block") {
                    Button("Paragraph") { m.draft.blocks.append(EdmBlock(type: "paragraph")); m.dirty = true }
                    Button("Button") { m.draft.blocks.append(EdmBlock(type: "button", label: "Open the app", url: "https://app.yourpoolmate.com.au")); m.dirty = true }
                    Button("Highlighted box") { m.draft.blocks.append(EdmBlock(type: "callout")); m.dirty = true }
                }.fixedSize()
            }
            TextField("Closing line before your sign-off", text: bind(\.closing)).textFieldStyle(.roundedBorder).disabled(locked)
            Text("Use {first_name} anywhere and it's replaced with each member's first name (or \"there\").")
                .font(.caption).foregroundStyle(.secondary)
        }
    }

    private func bind(_ path: WritableKeyPath<EdmDraft, String>) -> Binding<String> {
        Binding(get: { m.draft[keyPath: path] }, set: { m.draft[keyPath: path] = $0; m.dirty = true })
    }
}

struct BlockEditor: View {
    @Binding var block: EdmBlock
    let locked: Bool
    let onChange: () -> Void
    let onDelete: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(block.type == "button" ? "Button" : block.type == "callout" ? "Highlighted box" : "Paragraph")
                    .font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                Spacer()
                if !locked { Button(role: .destructive, action: onDelete) { Image(systemName: "trash") }.buttonStyle(.borderless) }
            }
            switch block.type {
            case "button":
                TextField("Button label", text: $block.label).onChange(of: block.label) { onChange() }
                TextField("https:// link", text: $block.url).onChange(of: block.url) { onChange() }
            case "callout":
                TextField("Box title", text: $block.title).onChange(of: block.title) { onChange() }
                TextEditor(text: $block.text).frame(minHeight: 50).onChange(of: block.text) { onChange() }
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(.quaternary))
            default:
                TextEditor(text: $block.text).frame(minHeight: 50).onChange(of: block.text) { onChange() }
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(.quaternary))
            }
        }
        .textFieldStyle(.roundedBorder)
        .disabled(locked)
        .padding(10)
        .background(.background.secondary, in: RoundedRectangle(cornerRadius: 8))
    }
}

struct SendBar: View {
    @ObservedObject var m: EdmModel
    let locked: Bool
    @Binding var confirmSend: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let n = m.notice { Label(n, systemImage: "paperplane").foregroundStyle(.green) }
            if locked {
                Text("This email has been sent. Start a new one to send again.").foregroundStyle(.secondary)
            } else {
                HStack {
                    Picker("Send to", selection: $m.audience) {
                        ForEach(audiences, id: \.id) { Text($0.label).tag($0.id) }
                    }
                    .frame(maxWidth: 300)
                    .onChange(of: m.audience) { Task { await m.checkAudience() } }
                    Spacer()
                    Button(m.audience == "me" ? "Send test to me" : "Send…") {
                        Task { await m.checkAudience(); if m.audienceInfo != nil { confirmSend = true } }
                    }
                    .disabled(m.currentId == nil || m.busy != nil || m.draft.subject.isEmpty)
                }
                if let a = m.audienceInfo {
                    Text(audienceText(a)).font(.caption).foregroundStyle(a.heldByAllowlist > 0 ? .orange : .secondary)
                }
            }
        }
        .padding(12)
        .task { await m.checkAudience() }
        .confirmationDialog(confirmTitle, isPresented: $confirmSend, titleVisibility: .visible) {
            Button(m.audience == "me" ? "Send test" : "Send to \(m.audienceInfo?.count ?? 0) people") { Task { await m.send() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text(m.audience == "me" ? "A copy goes to yourconnectionaustralia@gmail.com with [Test] in the subject."
                 : "This can't be undone. Each member gets their own copy with an unsubscribe link.\n\(m.audienceInfo?.sample.joined(separator: ", ") ?? "")")
        }
    }

    private var confirmTitle: String {
        m.audience == "me" ? "Send a test to yourself?" : "Send \"\(m.draft.subject)\" to \(m.audienceInfo?.count ?? 0) people?"
    }

    private func audienceText(_ a: AudienceInfo) -> String {
        var parts = ["\(a.count) recipient\(a.count == 1 ? "" : "s")"]
        if a.optedOut > 0 { parts.append("\(a.optedOut) unsubscribed") }
        if a.heldByAllowlist > 0 {
            parts.append("\(a.heldByAllowlist) held back by the email allowlist (pre-launch safety). Set the EMAIL_ALLOWLIST secret to * when you're ready to email everyone")
        }
        return parts.joined(separator: " · ")
    }
}
