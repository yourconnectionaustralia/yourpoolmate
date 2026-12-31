import SwiftUI

struct PairingView: View {
    @EnvironmentObject var state: AppState
    @State private var busy = false
    @State private var code = ""

    private var digits: String { code.filter(\.isNumber) }

    private func approve() {
        guard digits.count == 8, !busy else { return }
        Task { busy = true; await state.confirmPairing(code: digits); busy = false }
    }

    var body: some View {
        VStack(spacing: 18) {
            Image(systemName: "drop.circle.fill")
                .font(.system(size: 56))
                .foregroundStyle(Brand.ocean)
            Text("Your Pool Mate Admin").font(.largeTitle.weight(.bold))

            switch state.pairing {
            case .pending:
                Text("We've emailed you an 8-digit code (subject \"Your Pool Mate admin code\"). Type it here. It works for 30 minutes.")
                    .multilineTextAlignment(.center).frame(maxWidth: 460)
                TextField("1234 5678", text: $code)
                    .font(.system(size: 28, weight: .semibold, design: .monospaced))
                    .multilineTextAlignment(.center)
                    .textFieldStyle(.roundedBorder)
                    .frame(width: 240)
                    .onSubmit(approve)
                HStack {
                    Button("Approve this Mac", action: approve)
                        .keyboardShortcut(.defaultAction)
                        .controlSize(.large)
                        .disabled(digits.count != 8 || busy)
                    Button("Send a new code") { Task { busy = true; code = ""; await state.requestPairing(); busy = false } }
                }
            case let .offline(message):
                Text(message).multilineTextAlignment(.center).foregroundStyle(.secondary).frame(maxWidth: 460)
                Button("Try again") { Task { busy = true; await state.start(); busy = false } }
                    .keyboardShortcut(.defaultAction)
            case let .locked(message):
                Text(message).multilineTextAlignment(.center).foregroundStyle(.secondary).frame(maxWidth: 460)
                HStack {
                    Button("Try again") { Task { busy = true; await state.start(); busy = false } }
                        .keyboardShortcut(.defaultAction)
                    Button("Pair again") { state.unpair() }
                }
            default:
                Text("This Mac isn't paired yet. Pairing emails a code to the owner inbox. Once you type it in, this Mac keeps a private key in its Keychain and opens straight in.")
                    .multilineTextAlignment(.center).frame(maxWidth: 460)
                Button("Pair this Mac") { Task { busy = true; await state.requestPairing(); busy = false } }
                    .keyboardShortcut(.defaultAction)
                    .controlSize(.large)
            }
            if busy { ProgressView().controlSize(.small) }
            if let e = state.error {
                Text(e).foregroundStyle(.red).font(.callout).multilineTextAlignment(.center).frame(maxWidth: 460)
            }
        }
        .padding(40)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
