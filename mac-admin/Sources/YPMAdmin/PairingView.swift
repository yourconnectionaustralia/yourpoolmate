import SwiftUI

struct PairingView: View {
    @EnvironmentObject var state: AppState
    @State private var busy = false

    var body: some View {
        VStack(spacing: 18) {
            Image(systemName: "drop.circle.fill")
                .font(.system(size: 56))
                .foregroundStyle(Brand.ocean)
            Text("Your Pool Mate Admin").font(.largeTitle.weight(.bold))

            switch state.pairing {
            case .pending:
                Text("Check your inbox (yourconnectionaustralia@gmail.com) for \"Approve a Mac for Your Pool Mate admin\", press Yes, approve it, then come back here.")
                    .multilineTextAlignment(.center).frame(maxWidth: 460)
                HStack {
                    Button("Check again") { Task { busy = true; await state.start(); busy = false } }
                        .keyboardShortcut(.defaultAction)
                    Button("Send the email again") { Task { busy = true; await state.requestPairing(); busy = false } }
                }
            case let .offline(message):
                Text(message).multilineTextAlignment(.center).foregroundStyle(.secondary).frame(maxWidth: 460)
                Button("Try again") { Task { busy = true; await state.start(); busy = false } }
                    .keyboardShortcut(.defaultAction)
            default:
                Text("This Mac isn't paired yet. Pairing emails an approval link to the owner inbox. Once you approve it, this Mac keeps a private key in its Keychain and opens straight in.")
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
