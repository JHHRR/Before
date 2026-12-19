import AppKit
import WebKit

@main
final class Before: NSObject, NSApplicationDelegate, WKUIDelegate, WKDownloadDelegate, WKNavigationDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var activeDownloads = Set<WKDownload>()
    static func main() {
        let app = NSApplication.shared
        let delegate = Before()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let bar = NSMenu()
        let app = NSMenuItem()
        bar.addItem(app)
        app.submenu = NSMenu()
        app.submenu?.addItem(withTitle: "关于 Before", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.submenu?.addItem(withTitle: "隐藏 Before", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.submenu?.addItem(withTitle: "退出 Before", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = NSMenuItem()
        bar.addItem(edit)
        let menu = NSMenu(title:"编辑")
        edit.submenu = menu
        for (title, command, key) in [("撤销","undo:","z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            menu.addItem(withTitle:title,action:Selector(command),keyEquivalent:key)
        }
        NSApp.mainMenu = bar
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        web = WKWebView(frame:.zero, configuration:config)
        web.uiDelegate = self
        web.navigationDelegate = self
        let size = NSScreen.main?.visibleFrame.size ?? NSSize(width:1200,height:850)
        window = NSWindow(contentRect:NSRect(x:0,y:0,width:min(1160,size.width*0.91),height:min(845,size.height*0.91)),styleMask:[.titled,.closable,.resizable,.miniaturizable],backing:.buffered,defer:false)
        window.title = "Before"
        window.minSize = NSSize(width:380,height:520)
        window.contentView = web
        window.center()
        if CommandLine.arguments.contains("--smoke-test") {
            DispatchQueue.main.asyncAfter(deadline:.now()+15) { exit(2) }
        } else {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps:true)
        }
        let dir = Bundle.main.resourceURL!.appendingPathComponent("Web")
        web.loadFileURL(dir.appendingPathComponent("index.html"),allowingReadAccessTo:dir)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard CommandLine.arguments.contains("--smoke-test") else { return }
        webView.callAsyncJavaScript("""
            const f = new File(["TODO"],"example.txt");
            const rows = await inspect(f);
            const pdf = await PDFLib.PDFDocument.create();
            pdf.addPage().drawText("Before smoke test");
            const doc = new File([await pdf.save()],"example.pdf");
            const checks = await inspect(doc);
            const canvas = document.createElement("canvas");
            canvas.width = 40;
            canvas.height = 26;
            const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
            const photo = await loadPicture(new File([png], "sample.png", {type:"image/png"}));
            const valid = photo.bitmap.width === 40 && photo.bitmap.height === 26;
            photo.bitmap.close();
            return valid && !!document.querySelector(".hero") && rows[0].level === 1 && !!window.JSZip &&
                checks.some(x => x.title.includes("非空白字符"));
            """, arguments:[:], in:nil, in:.page) { result in
            switch result {
            case .success(let value):
                print("Before WebKit smoke test: ",value)
                exit((value as? Bool) == true ? 0 : 1)
            case .failure(let error):
                print(error)
                exit(1)
            }
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication) -> Bool { true }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.beginSheetModal(for:window) { result in completionHandler(result == .OK ? panel.urls : nil) }
    }
    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction, decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        if action.shouldPerformDownload && action.request.url?.scheme == "blob" { decisionHandler(.download) }
        else if action.request.url?.isFileURL == true && action.request.url?.lastPathComponent == "index.html" { decisionHandler(.allow) }
        else { decisionHandler(.cancel) }
    }
    func webView(_ webView:WKWebView, navigationAction:WKNavigationAction, didBecome download:WKDownload) {
        activeDownloads.insert(download)
        download.delegate = self
    }
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
        panel.beginSheetModal(for:window) { result in
            if result == .OK,let url = panel.url,!FileManager.default.fileExists(atPath:url.path) {
                completionHandler(url)
            } else {
                completionHandler(nil)
                self.activeDownloads.remove(download)
                if result == .OK { self.warn("为保留原件，请换一个未使用的文件名。") }
            }
        }
    }
    func warn(_ message:String) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for:window)
    }
    func downloadDidFinish(_ download:WKDownload) {activeDownloads.remove(download)}
    func download(_ download:WKDownload,didFailWithError error:Error,resumeData:Data?) {
        activeDownloads.remove(download)
        if (error as NSError).code != NSURLErrorCancelled {warn(error.localizedDescription)}
    }
}
