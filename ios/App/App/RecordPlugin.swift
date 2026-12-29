import Foundation
import AVFoundation
import Capacitor
import UIKit

/**
 * Native audio recorder (iOS AVAudioRecorder -> AAC/m4a).
 * Returns the recording as base64 so the app can upload it like any other evidence.
 * start() resolves only after recording has actually begun (permission handled by Capacitor).
 */
@CapacitorPlugin(name = "Record")
public class RecordPlugin: Plugin {
    private var recorder: AVAudioRecorder?
    private var fileURL: URL?
    private var startedAt = 0

    @objc public func start(_ call: PluginCall) {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.record, mode: .spokenAudio)
        try? session.setActive(true)
        if AVAudioSession.sharedInstance().isRecordingInputAvailable == false {
            call.reject("No microphone available")
            return
        }
        // request permission if needed
        AVAudioSession.sharedInstance().requestRecordPermission { granted in
            if !granted {
                call.reject("Microphone permission is denied.")
                return
            }
            self.beginRecording(call)
        }
    }

    private func beginRecording(_ call: PluginCall) {
        if let recorder = recorder {
            recorder.stop()
            recorder = nil
        }
        do {
            let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            let url = cache.appendingPathComponent("site-loop-voice-\(Int(Date().timeIntervalSince1970)).m4a")
            let settings: [String: Any] = [
                AVFormatIDKey: AVAudioFormatCommonFormat,
                AVSampleRateKey: 44100,
                AVNumberOfChannelsKey: 1,
                AVLinearPCMBitDepthKey: 16,
                AVLinearPCMIsFloatKey: false,
            ]
            let recorder = try AVAudioRecorder(forRecordingAt: url, settings: settings)
            recorder.delegate = self
            recorder.prepareToRecord()
            recorder.record()
            self.recorder = recorder
            self.fileURL = url
            self.startedAt = Int(Date().timeIntervalSince1970 * 1000)
            call.resolve()
        } catch {
            call.reject("Could not start recording: \(error.localizedDescription)")
        }
    }

    @objc public func stop(_ call: PluginCall) {
        guard let recorder = recorder, let fileURL = fileURL else {
            call.reject("Not recording")
            return
        }
        recorder.stop()
        recorder = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            do {
                let data = try Data(contentsOf: fileURL)
                let result = PluginResult(data: [
                    "base64": data.base64EncodedString(),
                    "mimeType": "audio/mp4",
                    "durationMs": Int(Date().timeIntervalSince1970 * 1000) - self.startedAt,
                    "bytes": data.count,
                ])
                call.resolve(result)
                try? FileManager.default.removeItem(at: fileURL)
            } catch {
                call.reject("Could not read recording: \(error.localizedDescription)")
            }
        }
    }
}

extension RecordPlugin: AVAudioRecorderDelegate {
    public func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool) {}
    public func audioRecorderDidFail(_ recorder: AVAudioRecorder, error: Error?) {}
}