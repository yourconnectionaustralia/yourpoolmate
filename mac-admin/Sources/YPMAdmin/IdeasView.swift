import SwiftUI

private let ideaStatuses: [(id: String, label: String)] = [
    ("new", "New"), ("exploring", "Exploring"), ("planned", "Planned"), ("done", "Done"), ("parked", "Parked"),
]

@MainActor
final class IdeasModel: ObservableObject {
    @Published var conversations: [Conversation] = []
    @Published var currentConversation: String?
    @Published var messages: [ChatMessage] = []
    @Published var ideas: [Idea] = []
    @Published var input = ""
    @Published var sending = false
    @Published var error: String?

    func loadAll() async {
        do {
            async let c = API.call("chat_list", as: ConversationList.self)
            async let i = API.call("ideas_list", as: IdeaList.self)
            conversations = try await c.conversations
            ideas = try await i.ideas
        } catch { self.error = error.localizedDescription }
    }

    func open(_ id: String?) async {
        currentConversation = id
        messages = []
        guard let id else { return }
        do { messages = try await API.call("chat_get", ["id": id], as: MessageList.self).messages }
        catch { self.error = error.localizedDescription }
    }

    func send() async {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !sending else { return }
        input = ""
        sending = true
        defer { sending = false }
        let stamp = ISO8601DateFormatter().string(from: Date())
        messages.append(ChatMessage(id: UUID().uuidString, role: "user", content: text, createdAt: stamp))
        var params: [String: Any] = ["message": text]
        if let c = currentConversation { params["conversation_id"] = c }
        do {
            let r = try await API.call("chat_send", params, as: ChatReply.self)
            messages.append(ChatMessage(id: UUID().uuidString, role: "assistant", content: r.reply, createdAt: ISO8601DateFormatter().string(from: Date())))
            if currentConversation == nil {
                currentConversation = r.conversationId
                conversations = (try? await API.call("chat_list", as: ConversationList.self).conversations) ?? conversations
            }
        } catch {
            self.error = error.localizedDescription
            input = text
            messages.removeLast()
        }
    }

    func deleteConversation(_ c: Conversation) async {
        do {
            _ = try await API.call("chat_delete", ["id": c.id], as: OK.self)
            if currentConversation == c.id { await open(nil) }
            conversations.removeAll { $0.id == c.id }
        } catch { self.error = error.localizedDescription }
    }

    func saveIdea(id: String? = nil, title: String, body: String, status: String = "new", fromChat: Bool = false) async {
        var p: [String: Any] = ["title": title, "body": body, "status": status]
        if let id { p["id"] = id }
        if fromChat, let c = currentConversation { p["conversation_id"] = c }
        do {
            let saved = try await API.call("idea_save", p, as: IdeaSaved.self).idea
            if let i = ideas.firstIndex(where: { $0.id == saved.id }) { ideas[i] = saved } else { ideas.insert(saved, at: 0) }
        } catch { self.error = error.localizedDescription }
    }

    func deleteIdea(_ idea: Idea) async {
        do { _ = try await API.call("idea_delete", ["id": idea.id], as: OK.self); ideas.removeAll { $0.id == idea.id } }
        catch { self.error = error.localizedDescription }
    }
}

struct IdeasView: View {
    @StateObject private var m = IdeasModel()
    @State private var tab = "chat"

    var body: some View {
        VStack(spacing: 0) {
            Picker("", selection: $tab) {
                Text("Chat with Claude").tag("chat")
                Text("Saved ideas (\(m.ideas.count))").tag("ideas")
            }
            .pickerStyle(.segmented).labelsHidden().frame(maxWidth: 360).padding(10)
            Divider()
            if tab == "chat" { ChatPane(m: m) } else { IdeasBoard(m: m) }
        }
        .task { await m.loadAll() }
        .alert("Ideas", isPresented: Binding(get: { m.error != nil }, set: { if !$0 { m.error = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(m.error ?? "") }
        .navigationTitle("Ideas")
    }
}

struct ChatPane: View {
    @ObservedObject var m: IdeasModel

    var body: some View {
        HSplitView {
            VStack(spacing: 0) {
                Button { Task { await m.open(nil) } } label: { Label("New chat", systemImage: "plus.bubble").frame(maxWidth: .infinity) }
                    .padding(10)
                List(m.conversations, selection: Binding(get: { m.currentConversation }, set: { id in Task { await m.open(id) } })) { c in
                    VStack(alignment: .leading) {
                        Text(c.title).lineLimit(2)
                        Text(DateFormat.relative(c.updatedAt)).font(.caption2).foregroundStyle(.tertiary)
                    }
                    .tag(c.id)
                    .contextMenu { Button("Delete chat", role: .destructive) { Task { await m.deleteConversation(c) } } }
                }
            }
            .frame(minWidth: 200, idealWidth: 230, maxWidth: 300)

            VStack(spacing: 0) {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 14) {
                            if m.messages.isEmpty {
                                VStack(alignment: .leading, spacing: 8) {
                                    Text("Talk through an idea for Your Pool Mate.").font(.title3.weight(.semibold))
                                    Text("Claude knows the product, pricing, customer and business model, plus today's numbers. Chats and saved ideas stay here.")
                                        .foregroundStyle(.secondary)
                                    ForEach(["What should I focus on in the two weeks before the Facebook Group launch?",
                                             "Ideas to lift trial-to-paid conversion without discounting",
                                             "How could pool shops get value from us before we charge them?"], id: \.self) { s in
                                        Button(s) { m.input = s }.buttonStyle(.link)
                                    }
                                }.padding(.top, 20)
                            }
                            ForEach(m.messages) { msg in
                                MessageRow(msg: msg) { title, body in
                                    Task { await m.saveIdea(title: title, body: body, fromChat: true) }
                                }.id(msg.id)
                            }
                            if m.sending {
                                HStack { ProgressView().controlSize(.small); Text("Claude is thinking…").foregroundStyle(.secondary) }.id("typing")
                            }
                        }
                        .padding(20)
                    }
                    .onChange(of: m.messages.count) { withAnimation { proxy.scrollTo(m.sending ? "typing" : m.messages.last?.id, anchor: .bottom) } }
                    .onChange(of: m.sending) { if m.sending { withAnimation { proxy.scrollTo("typing", anchor: .bottom) } } }
                }
                Divider()
                HStack(alignment: .bottom) {
                    TextEditor(text: $m.input)
                        .font(.body)
                        .frame(minHeight: 44, maxHeight: 140)
                        .overlay(RoundedRectangle(cornerRadius: 6).stroke(.quaternary))
                    Button { Task { await m.send() } } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }
                        .buttonStyle(.borderless)
                        .keyboardShortcut(.return, modifiers: .command)
                        .disabled(m.sending || m.input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        .help("Send (⌘↩)")
                }
                .padding(12)
            }
            .frame(minWidth: 480)
        }
    }
}

struct MessageRow: View {
    let msg: ChatMessage
    let onSave: (String, String) -> Void
    @State private var saved = false

    /// Claude ends a keeper with "Idea to save: <title>".
    var suggestedTitle: String? {
        guard msg.role == "assistant" else { return nil }
        for line in msg.content.split(separator: "\n").reversed() {
            let t = line.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "**", with: "")
            if t.lowercased().hasPrefix("idea to save:") {
                return String(t.dropFirst("idea to save:".count)).trimmingCharacters(in: .whitespaces)
            }
        }
        return nil
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(msg.role == "user" ? "You" : "Claude").font(.caption.weight(.semibold)).foregroundStyle(msg.role == "user" ? Brand.ocean : Brand.mid)
            Text((try? AttributedString(markdown: msg.content, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(msg.content))
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .background(msg.role == "user" ? Brand.ocean.opacity(0.08) : Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
            if msg.role == "assistant" {
                HStack {
                    if let t = suggestedTitle {
                        Button(saved ? "Saved" : "Save idea: \(t)") { onSave(t, msg.content); saved = true }.disabled(saved)
                    }
                    Button(saved ? "Saved" : "Save as idea") {
                        let title = suggestedTitle ?? String(msg.content.split(separator: "\n").first ?? "Idea").prefix(80).description
                        onSave(title, msg.content); saved = true
                    }
                    .buttonStyle(.link).disabled(saved)
                    Button("Copy") { NSPasteboard.general.clearContents(); NSPasteboard.general.setString(msg.content, forType: .string) }
                        .buttonStyle(.link)
                }
                .font(.caption)
            }
        }
    }
}

struct IdeasBoard: View {
    @ObservedObject var m: IdeasModel
    @State private var selection: String?
    @State private var filter = "all"

    var shown: [Idea] { filter == "all" ? m.ideas : m.ideas.filter { $0.status == filter } }

    var body: some View {
        HSplitView {
            VStack(spacing: 0) {
                HStack {
                    Picker("Show", selection: $filter) {
                        Text("All").tag("all")
                        ForEach(ideaStatuses, id: \.id) { Text($0.label).tag($0.id) }
                    }.frame(maxWidth: 200)
                    Spacer()
                    Button { Task { await m.saveIdea(title: "New idea", body: "") ; selection = m.ideas.first?.id } } label: { Label("New idea", systemImage: "plus") }
                }.padding(10)
                List(shown, selection: $selection) { i in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(i.title).lineLimit(2)
                        HStack {
                            LevelBadge(level: (ideaStatuses.first { $0.id == i.status }?.label ?? i.status).uppercased())
                            if i.source == "chat" { Image(systemName: "bubble.left").font(.caption2).foregroundStyle(.secondary) }
                            Text(DateFormat.relative(i.updatedAt)).font(.caption2).foregroundStyle(.tertiary)
                        }
                    }.tag(i.id)
                }
                .overlay { if shown.isEmpty { EmptyNote(text: "No ideas yet. Save one from a chat, or add one.") } }
            }
            .frame(minWidth: 280, idealWidth: 320)

            Group {
                if let id = selection, let idea = m.ideas.first(where: { $0.id == id }) {
                    IdeaEditor(idea: idea, m: m)
                } else {
                    EmptyNote(text: "Pick an idea.").frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .frame(minWidth: 420)
        }
    }
}

struct IdeaEditor: View {
    let idea: Idea
    @ObservedObject var m: IdeasModel
    @State private var title = ""
    @State private var bodyText = ""
    @State private var status = "new"
    @State private var confirmDelete = false

    var changed: Bool { title != idea.title || bodyText != idea.body || status != idea.status }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextField("Title", text: $title).font(.title3).textFieldStyle(.roundedBorder)
            Picker("Status", selection: $status) { ForEach(ideaStatuses, id: \.id) { Text($0.label).tag($0.id) } }
                .pickerStyle(.segmented)
            TextEditor(text: $bodyText).font(.body)
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(.quaternary))
            HStack {
                Button("Save") { Task { await m.saveIdea(id: idea.id, title: title, body: bodyText, status: status) } }
                    .keyboardShortcut("s", modifiers: .command).disabled(!changed || title.isEmpty)
                Spacer()
                Text("Added \(DateFormat.short(idea.createdAt))").font(.caption).foregroundStyle(.secondary)
                Button("Delete", role: .destructive) { confirmDelete = true }
            }
        }
        .pagePadding()
        .onAppear(perform: reset)
        .onChange(of: idea.id) { reset() }
        .confirmationDialog("Delete this idea?", isPresented: $confirmDelete) {
            Button("Delete", role: .destructive) { Task { await m.deleteIdea(idea) } }
        }
    }

    func reset() { title = idea.title; bodyText = idea.body; status = idea.status }
}
