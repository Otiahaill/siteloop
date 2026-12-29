import Foundation
import UIKit
import Capacitor
import PrintKit

/**
 * Opens/prints the generated PDF on iOS (no re-render, so vector quality is kept).
 * open(): share/export the PDF via the share sheet; print(): system print dialog.
 */
@CapacitorPlugin(name = "PdfOpen")
public class PdfOpenPlugin: Plugin {
    private func fileURL(from call: PluginCall) -> URL? {
        guard let path = call.getString("path") else { return nil }
        if path.hasPrefix("file://") { return URL(string: path) }
        return URL(fileURLWithPath: path)
    }

    @objc public func open(_ call: PluginCall) {
        guard let url = fileURL(from: call), FileManager.default.fileExists(atPath: url.path) else {
            call.reject("File not found")
            return
        }
        let presenter = UIApplication.shared.rootViewController
        let activity = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        if let presenter = presenter {
            if presenter.responds(to: #selector(UIViewController.popoverPresentationController)) {
                activity.popoverPresentationController?.sourceView = presenter.view
            }
            presenter.present(activity, animated: true)
            call.resolve()
        } else {
            call.reject("No presenter")
        }
    }

    @objc public func print(_ call: PluginCall) {
        guard let url = fileURL(from: call), FileManager.default.fileExists(atPath: url.path) else {
            call.reject("File not found")
            return
        }
        let printer = UIPrintInteractionController.printJob(withURL: url)
        printer.printingOptions = [.collapsiblePageBounds, .shrinkToFit]
        guard let presenter = UIApplication.shared.rootViewController else {
            call.reject("No presenter")
            return
        }
        let completed = UIPrintInteractionController.presentCurrent(printController: printer, animated: true) { _, done, _ in
            call.resolve(["ok": done])
        }
        if !completed { call.reject("Print cancelled") }
    }
}

extension UIApplication {
    var rootViewController: UIViewController? {
        guard let window = scenes.first(where: { $0.activationState == .foregroundActive })?.window else { return nil }
        return window.rootViewController
    }
}