import SwiftUI
import WebKit

enum Brand {
    /// Text and chart marks: a lighter step in dark mode, so it stays readable.
    static let ocean = Color(nsColor: NSColor(name: nil) { look in
        look.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            ? NSColor(srgbRed: 0x4F / 255, green: 0xB4 / 255, blue: 0xD3 / 255, alpha: 1)
            : NSColor(srgbRed: 0x0B / 255, green: 0x77 / 255, blue: 0x99 / 255, alpha: 1)
    })
    /// Behind white text, the same in both modes.
    static let oceanFill = Color(red: 0x0B / 255, green: 0x77 / 255, blue: 0x99 / 255)
    static let depth = Color(red: 0x06 / 255, green: 0x3B / 255, blue: 0x4C / 255)
    static let sun = Color(red: 0xFF / 255, green: 0xD1 / 255, blue: 0x66 / 255)
    static let mid = Color(red: 0x4E / 255, green: 0x66 / 255, blue: 0x71 / 255)
}

struct StatTile: View {
    let title: String
    let value: String
    var detail: String? = nil
    var tint: Color = Brand.ocean

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.subheadline).foregroundStyle(.secondary)
            Text(value).font(.system(size: 30, weight: .bold, design: .rounded)).foregroundStyle(tint)
                .lineLimit(1).minimumScaleFactor(0.6)
            if let detail { Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(2, reservesSpace: true) }
        }
        .padding(16)
        .frame(maxWidth: .infinity, minHeight: 122, alignment: .topLeading)
        .accessibilityElement(children: .combine)
        .background(.background.secondary, in: RoundedRectangle(cornerRadius: 12))
    }
}

struct Card<Content: View>: View {
    let title: String
    var trailing: AnyView? = nil
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(title).font(.headline)
                Spacer()
                if let trailing { trailing }
            }
            content
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(.background.secondary, in: RoundedRectangle(cornerRadius: 12))
    }
}

struct LevelBadge: View {
    let level: String
    var body: some View {
        Text(level)
            .font(.caption2.weight(.bold))
            .padding(.horizontal, 6).padding(.vertical, 2)
            .background(color.opacity(0.18), in: Capsule())
            .foregroundStyle(color)
    }
    var color: Color {
        switch level.uppercased() {
        case "ERROR", "FAILED": return .red
        case "WARN", "SKIPPED": return .orange
        case "SENT", "DONE", "OK": return .green
        default: return .secondary
        }
    }
}

struct EmptyNote: View {
    let text: String
    var body: some View {
        Text(text).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .center).padding()
    }
}

/// Needs a dashboard to load first.
struct NeedsOverview<Content: View>: View {
    @EnvironmentObject var state: AppState
    @ViewBuilder var content: (Overview) -> Content
    var body: some View {
        if let o = state.overview {
            content(o)
        } else if state.loading {
            ProgressView("Loading…").frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            VStack(spacing: 12) {
                Text("No data yet.").foregroundStyle(.secondary)
                Button("Load") { Task { await state.refresh() } }
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

/// Renders an email's HTML. Links open in the browser, scripts are off.
struct HTMLPreview: NSViewRepresentable {
    let html: String

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        let v = WKWebView(frame: .zero, configuration: config)
        v.navigationDelegate = context.coordinator
        return v
    }

    func updateNSView(_ v: WKWebView, context: Context) {
        if context.coordinator.last != html {
            context.coordinator.last = html
            v.loadHTMLString(html, baseURL: nil)
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        var last = ""
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if action.navigationType == .linkActivated, let url = action.request.url {
                NSWorkspace.shared.open(url)
                decisionHandler(.cancel)
            } else {
                decisionHandler(.allow)
            }
        }
    }
}

extension View {
    func pagePadding() -> some View { self.padding(20) }
}
