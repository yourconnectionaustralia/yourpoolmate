import SwiftUI

private let statuses: [(id: String, label: String)] = [
    ("new", "New"), ("in_progress", "In progress"), ("done", "Done"), ("wont_do", "Won't do"),
]

private func statusLabel(_ s: String) -> String { statuses.first { $0.id == s }?.label ?? s }

private func sourceLabel(_ s: String) -> String {
    switch s {
    case "feedback_rounds": return "Feedback panel"
    case "suggestions": return "Pinned note"
    default: return "Feedback form"
    }
}

struct FeedbackView: View {
    @EnvironmentObject var state: AppState
    @State private var items: [FeedbackItem] = []
    @State private var filter = "open"
    @State private var selection: String?
    @State private var loading = false
    @State private var error: String?

    var shown: [FeedbackItem] {
        items.filter {
            switch filter {
            case "open": return $0.status == "new" || $0.status == "in_progress"
            case "closed": return $0.status == "done" || $0.status == "wont_do"
            default: return true
            }
        }
    }

    var body: some View {
        HSplitView {
            VStack(spacing: 0) {
                Picker("", selection: $filter) {
                    Text("Open").tag("open"); Text("Closed").tag("closed"); Text("All").tag("all")
                }
                .pickerStyle(.segmented).labelsHidden().padding(10)
                List(shown, selection: $selection) { f in
                    VStack(alignment: .leading, spacing: 3) {
                        HStack {
                            LevelBadge(level: statusLabel(f.status).uppercased())
                            Text(sourceLabel(f.source)).font(.caption).foregroundStyle(.secondary)
                            Spacer()
                            Text(DateFormat.relative(f.createdAt)).font(.caption2).foregroundStyle(.tertiary)
                        }
                        Text(f.text).lineLimit(3)
                        if let from = f.from { Text(from).font(.caption2).foregroundStyle(.secondary) }
                    }
                    .tag(f.key)
                }
                .overlay { if shown.isEmpty && !loading { EmptyNote(text: "Nothing here.") } }
            }
            .frame(minWidth: 320, idealWidth: 380)

            Group {
                if let key = selection, let i = items.firstIndex(where: { $0.key == key }) {
                    FeedbackDetail(item: $items[i]) { await load() }
                } else {
                    EmptyNote(text: "Pick a piece of feedback.").frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .frame(minWidth: 420)
        }
        .task { await load() }
        .toolbar { ToolbarItem { Button { Task { await load() } } label: { Label("Reload", systemImage: "arrow.triangle.2.circlepath") } } }
        .alert("Feedback", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(error ?? "") }
        .navigationTitle("Feedback (\(items.filter { $0.status == "new" }.count) new)")
    }

    func load() async {
        loading = true
        defer { loading = false }
        do { items = try await API.call("feedback_list", as: FeedbackList.self).items }
        catch { self.error = error.localizedDescription }
    }
}

struct FeedbackDetail: View {
    @Binding var item: FeedbackItem
    let reload: () async -> Void
    @State private var note = ""
    @State private var saving = false
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text(sourceLabel(item.source)).font(.title3.weight(.semibold))
                    Spacer()
                    Text(DateFormat.short(item.createdAt)).foregroundStyle(.secondary)
                }
                Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: 4) {
                    if let f = item.from { GridRow { Text("From").foregroundStyle(.secondary); Text(f).textSelection(.enabled) } }
                    if let w = item.where { GridRow { Text("Where").foregroundStyle(.secondary); Text(w) } }
                    if let k = item.kind { GridRow { Text("Type").foregroundStyle(.secondary); Text(k) } }
                    if let r = item.rating { GridRow { Text("Rating").foregroundStyle(.secondary); Text(String(repeating: "★", count: max(0, min(5, r)))) } }
                }
                Text(item.text).font(.body).textSelection(.enabled)
                    .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                    .background(.background.secondary, in: RoundedRectangle(cornerRadius: 8))
                if let d = item.device { Text(d).font(.caption2).foregroundStyle(.tertiary).textSelection(.enabled) }

                Divider()
                Text("Triage").font(.headline)
                Picker("Status", selection: Binding(get: { item.status }, set: { s in Task { await save(status: s) } })) {
                    ForEach(statuses, id: \.id) { Text($0.label).tag($0.id) }
                }
                .pickerStyle(.segmented)
                Text("What was done (optional)").font(.caption).foregroundStyle(.secondary)
                TextEditor(text: $note).frame(minHeight: 70)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(.quaternary))
                HStack {
                    Button("Save note") { Task { await save(status: item.status) } }.disabled(saving || note == (item.note ?? ""))
                    if saving { ProgressView().controlSize(.small) }
                    if let e = error { Text(e).foregroundStyle(.red).font(.caption) }
                }
            }
            .pagePadding()
        }
        .onAppear { note = item.note ?? "" }
        .onChange(of: item.key) { note = item.note ?? "" }
    }

    func save(status: String) async {
        saving = true
        defer { saving = false }
        do {
            _ = try await API.call("feedback_update", ["source": item.source, "item_id": item.id, "status": status, "note": note], as: OK.self)
            item.status = status
            item.note = note
            error = nil
        } catch { self.error = error.localizedDescription }
    }
}
