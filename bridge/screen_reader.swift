// Reads the track title and artist off the Rekordbox window and sends them to Crowd DJ. macOS only.
//   swift bridge/screen_reader.swift setup                 (once: point at each deck's title area)
//   swift bridge/screen_reader.swift watch --token TOKEN   (during the party)
// Needs Screen Recording permission for Terminal. Reads only the two boxes you mark.
import Cocoa
import Vision

struct Box: Codable { var x: Int; var y: Int; var w: Int; var h: Int }

let configURL = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".crowddj-screen.json")
let args = Array(CommandLine.arguments.dropFirst())

func option(_ name: String, _ fallback: String) -> String {
    if let i = args.firstIndex(of: name), i + 1 < args.count { return args[i + 1] }
    return fallback
}

func point(_ prompt: String) -> CGPoint {
    print(prompt)
    print("  Hover the mouse there, then press Enter in Terminal (don't click).")
    _ = readLine()
    return CGEvent(source: nil)?.location ?? .zero
}

func setup() {
    var boxes: [Box] = []
    print("Make Rekordbox visible next to this Terminal window, with a track on both decks.\n")
    for n in 1...2 {
        let a = point("Deck \(n): TOP LEFT corner, just above and left of the song title.")
        let b = point("Deck \(n): BOTTOM RIGHT corner, just below the artist name and right of where a long title ends.")
        boxes.append(Box(x: Int(min(a.x, b.x)), y: Int(min(a.y, b.y)), w: max(20, Int(abs(b.x - a.x))), h: max(10, Int(abs(b.y - a.y)))))
    }
    do {
        try JSONEncoder().encode(boxes).write(to: configURL)
    } catch {
        print("Could not save: \(error)")
        exit(1)
    }
    print("\nSaved. What I can read now:")
    for (i, box) in boxes.enumerated() {
        let lines = read(box)
        print("  Deck \(i + 1): \(lines.isEmpty ? "nothing (check Screen Recording permission)" : lines.joined(separator: " | "))")
    }
    print("\nIf that is wrong, run setup again.")
}

func read(_ box: Box) -> [String] {
    let file = NSTemporaryDirectory() + "crowddj-deck.png"
    try? FileManager.default.removeItem(atPath: file)
    let shot = Process()
    shot.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    shot.arguments = ["-x", "-R", "\(box.x),\(box.y),\(box.w),\(box.h)", file]
    do { try shot.run() } catch { return [] }
    shot.waitUntilExit()
    guard let image = NSImage(contentsOfFile: file), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return [] }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([request])
    // Top line first, then left to right (Vision's origin is bottom left)
    let found = (request.results ?? []).sorted { a, b in
        if abs(a.boundingBox.midY - b.boundingBox.midY) > 0.2 { return a.boundingBox.midY > b.boundingBox.midY }
        return a.boundingBox.minX < b.boundingBox.minX
    }
    return found.compactMap { $0.topCandidates(1).first?.string.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
}

func send(_ base: String, _ token: String, _ decks: [[String: Any]]) -> Bool {
    guard let url = URL(string: base + "/api/bridge/decks") else { return false }
    var req = URLRequest(url: url, timeoutInterval: 5)
    req.httpMethod = "POST"
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.setValue(token, forHTTPHeaderField: "x-bridge-token")
    req.httpBody = try? JSONSerialization.data(withJSONObject: ["source": "screen", "decks": decks])
    let done = DispatchSemaphore(value: 0)
    var ok = false
    URLSession.shared.dataTask(with: req) { _, response, _ in
        ok = (response as? HTTPURLResponse)?.statusCode == 200
        done.signal()
    }.resume()
    done.wait()
    return ok
}

func watch() {
    guard let data = try? Data(contentsOf: configURL), let boxes = try? JSONDecoder().decode([Box].self, from: data) else {
        print("Run setup first: swift bridge/screen_reader.swift setup")
        exit(1)
    }
    let token = option("--token", "")
    let base = option("--url", "http://127.0.0.1:3000")
    if token.isEmpty { print("Add --token (shown when you run npm start)"); exit(1) }
    var lastRead = ["", ""]
    var sent = ["", ""]
    print("Watching both decks. Ctrl+C to stop.")
    while true {
        var updates: [[String: Any]] = []
        var seen: [Int: String] = [:]
        for (i, box) in boxes.enumerated() {
            let lines = read(box)
            let key = lines.prefix(2).joined(separator: "\n")
            // Wait for two identical reads so half-drawn text is never sent
            if key == lastRead[i] && key != sent[i] && !key.isEmpty {
                if key.lowercased().contains("not loaded") {
                    updates.append(["n": i + 1, "clear": true])
                } else {
                    updates.append(["n": i + 1, "title": lines[0], "artist": lines.count > 1 ? lines[1] : ""])
                }
                seen[i] = key
            }
            lastRead[i] = key
        }
        // Sent every time, even when empty, so the app knows the reader is running
        if send(base, token, updates) {
            for (i, key) in seen {
                sent[i] = key
                print("Deck \(i + 1): \(key.replacingOccurrences(of: "\n", with: " - "))")
            }
        } else {
            print("Cannot reach Crowd DJ. Is npm start running, and is the token right?")
        }
        Thread.sleep(forTimeInterval: 1)
    }
}

switch args.first {
case "setup": setup()
case "watch": watch()
default: print("Use: swift bridge/screen_reader.swift setup | watch --token TOKEN")
}
