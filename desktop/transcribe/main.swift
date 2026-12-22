// Transcribes a video or audio file with the speech model built into macOS 26, all on this Mac.
//   transcribe check [language]       is it possible here? One line: ready | needs-language | no, then the language
//   transcribe get [language]         gets the language from Apple if it isn't on this Mac yet
//   transcribe file <path> [language] the words, a line each: W <tab> start <tab> end <tab> text (seconds into the file)
// A blank "S" line starts each stretch of speech, and "P <0-1>" says how far through it is. An error is "E" and a reason.
import AVFoundation
import Foundation
import Speech

setvbuf(stdout, nil, _IOLBF, 0)
func say(_ parts: String...) { print(parts.joined(separator: "\t")) }
func clean(_ s: String) -> String {
  s.components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }.joined(separator: " ")
}
struct Problem: Error { let reason: String }

@available(macOS 26.0, *)
func language(_ asked: String?) async -> Locale? {
  let wanted = asked.map { [$0] } ?? Locale.preferredLanguages
  for id in wanted {
    if let l = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: id)) { return l }
  }
  return nil
}

@available(macOS 26.0, *)
func transcriber(_ l: Locale) -> SpeechTranscriber {
  SpeechTranscriber(locale: l, transcriptionOptions: [], reportingOptions: [], attributeOptions: [.audioTimeRange])
}

/// Every channel of every sound track, added into one. macOS's own mix takes a recorder's 8 or 16 channels for surround
/// sound and drops some of them, and the microphone can be on any.
final class Mix {
  private var outputs: [AVAssetReaderTrackOutput] = []
  private var waiting: [[Float]] = [] // each track's samples not used yet
  private var ended: [Bool] = []
  private var loudest: Float = 1
  private(set) var used = 0 // samples given out so far
  private let rate: Double
  init(rate: Double) { self.rate = rate }

  /// Seconds into the file of the next samples.
  var at: Double { Double(used) / rate }

  func add(_ track: AVAssetTrack, to reader: AVAssetReader) -> Bool {
    let out = AVAssetReaderTrackOutput(track: track, outputSettings: [
      AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true,
      AVLinearPCMIsNonInterleaved: false, AVLinearPCMIsBigEndianKey: false,
    ])
    guard reader.canAdd(out) else { return false }
    reader.add(out)
    outputs.append(out)
    waiting.append([])
    ended.append(false)
    return true
  }

  private func read(_ k: Int) {
    guard let sample = outputs[k].copyNextSampleBuffer() else { ended[k] = true; return }
    guard let about = CMSampleBufferGetFormatDescription(sample), let format = CMAudioFormatDescriptionGetStreamBasicDescription(about)?.pointee,
      let block = CMSampleBufferGetDataBuffer(sample)
    else { return }
    let channels = max(1, Int(format.mChannelsPerFrame))
    var all = [Float](repeating: 0, count: CMBlockBufferGetDataLength(block) / 4)
    guard CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: all.count * 4, destination: &all) == noErr else { return }
    // A track that starts late has silence first, so its words keep their times.
    let start = CMSampleBufferGetPresentationTimeStamp(sample).seconds
    let gap = start.isFinite ? Int((start * rate).rounded()) - used - waiting[k].count : 0
    if gap > Int(rate / 50) { waiting[k].append(contentsOf: repeatElement(0, count: gap)) }
    for f in 0..<(all.count / channels) {
      var sum: Float = 0
      for c in 0..<channels { sum += all[f * channels + c] }
      waiting[k].append(sum)
    }
  }

  /// The next stretch, or nil at the end. Once the sum has been too loud it's turned down from there on, so it never clips.
  func next() -> [Float]? {
    for k in outputs.indices { while waiting[k].isEmpty && !ended[k] { read(k) } }
    let ready = waiting.filter { !$0.isEmpty }
    guard let n = ready.map(\.count).min() else { return nil }
    var sum = [Float](repeating: 0, count: n)
    for w in ready { for i in 0..<n { sum[i] += w[i] } }
    for k in waiting.indices where !waiting[k].isEmpty { waiting[k].removeFirst(n) }
    used += n
    loudest = sum.reduce(loudest) { max($0, abs($1)) }
    return sum.map { $0 / loudest }
  }
}

@available(macOS 26.0, *)
func transcribe(_ path: String, _ l: Locale) async throws {
  let asset = AVURLAsset(url: URL(fileURLWithPath: path))
  let tracks: [AVAssetTrack]
  do { tracks = try await asset.loadTracks(withMediaType: .audio) } catch { throw Problem(reason: "unreadable") }
  if tracks.isEmpty { throw Problem(reason: "no-sound") }
  let length = try await asset.load(.duration).seconds

  let module = transcriber(l)
  guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]) else { throw Problem(reason: "no-format") }
  let reader = try AVAssetReader(asset: asset)
  let mix = Mix(rate: format.sampleRate)
  for t in tracks where !mix.add(t, to: reader) { throw Problem(reason: "unreadable") }
  guard reader.startReading() else { throw Problem(reason: "unreadable") }

  let results = Task {
    for try await r in module.results {
      say("S")
      for run in r.text.runs {
        guard let t = run.audioTimeRange else { continue }
        let w = clean(String(r.text[run.range].characters))
        if !w.isEmpty { say("W", String(format: "%.3f", t.start.seconds), String(format: "%.3f", t.end.seconds), w) }
      }
    }
  }

  // Read as the model asks for it, so a long file is never all in memory.
  nonisolated(unsafe) let sound = mix
  nonisolated(unsafe) var last = -1.0
  let input = AsyncStream<AnalyzerInput>(unfolding: {
    let at = sound.at
    let start = CMTime(value: CMTimeValue(sound.used), timescale: CMTimeScale(format.sampleRate))
    guard let samples = sound.next(), let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)) else { return nil }
    buffer.frameLength = AVAudioFrameCount(samples.count)
    if let to = buffer.int16ChannelData?[0] {
      for (i, x) in samples.enumerated() { to[i] = Int16(max(-1, min(1, x)) * 32767) }
    } else if let to = buffer.floatChannelData?[0] {
      for (i, x) in samples.enumerated() { to[i] = x }
    } else { return nil }
    if length > 0, at / length - last >= 0.02 {
      last = at / length
      say("P", String(format: "%.2f", min(1, last)))
    }
    return AnalyzerInput(buffer: buffer, bufferStartTime: start)
  })
  let analyzer = SpeechAnalyzer(modules: [module])
  if let end = try await analyzer.analyzeSequence(input) { try await analyzer.finalizeAndFinish(through: end) } else { await analyzer.cancelAndFinishNow() }
  try await results.value
  if reader.status == .failed { throw Problem(reason: "unreadable") }
  say("DONE", l.identifier(.bcp47))
}

@available(macOS 26.0, *)
func main(_ what: String, _ args: [String]) async {
  let asked = what == "file" ? (args.count > 2 ? args[2] : nil) : (args.count > 1 ? args[1] : nil)
  do {
    guard SpeechTranscriber.isAvailable else { throw Problem(reason: "not-this-mac") }
    guard let l = await language(asked) else { throw Problem(reason: "language") }
    let name = l.identifier(.bcp47)
    let module = transcriber(l)
    // Not AssetInventory.status: with word times asked for, it says a language that's here and works isn't (macOS 26.7).
    let ready = await SpeechTranscriber.installedLocales.contains { $0.identifier(.bcp47) == name }
    switch what {
    case "check":
      say(ready ? "ready" : "needs-language", name)
    case "get":
      if let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) { try await request.downloadAndInstall() }
      say("ready", name)
    default:
      if !ready { throw Problem(reason: "needs-language") }
      try await transcribe(args[1], l)
    }
    exit(0)
  } catch {
    let reason = (error as? Problem)?.reason ?? clean(error.localizedDescription)
    say(what == "check" ? "no" : "E", reason)
    exit(what == "check" ? 0 : 1)
  }
}
let args = Array(CommandLine.arguments.dropFirst())
guard let what = args.first, ["check", "get", "file"].contains(what), what != "file" || args.count > 1 else {
  FileHandle.standardError.write(Data("transcribe check|get [language], or transcribe file <path> [language]\n".utf8))
  exit(2)
}
if #available(macOS 26.0, *) {
  Task { await main(what, args) }
} else {
  say(what == "check" ? "no" : "E", "old-macos")
  exit(what == "check" ? 0 : 1)
}
RunLoop.main.run()
