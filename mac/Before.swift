import AppKit
import WebKit

@main
final class Before: NSObject, NSApplicationDelegate, WKUIDelegate, WKDownloadDelegate, WKNavigationDelegate, WKScriptMessageHandler, NSMenuItemValidation {
    var window: NSWindow!
    var web: WKWebView!
    private var enabledCommands = Set<String>()
    private var smokePickerCalled = false
    private var smokeOutput: URL?
    var activeDownloads = Set<WKDownload>()
    static func main() {
        let app = NSApplication.shared
        let delegate = Before()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    private func addMenu(_ title: String, to bar: NSMenu) -> NSMenu {
        let item = NSMenuItem()
        bar.addItem(item)
        let menu = NSMenu(title: title)
        item.submenu = menu
        return menu
    }

    private func addCommand(_ menu: NSMenu, _ title: String, _ id: String,
                            _ key: String, modifiers: NSEvent.ModifierFlags = [.command]) {
        let item = menu.addItem(withTitle: title, action: #selector(runCommand(_:)), keyEquivalent: key)
        item.target = self
        item.representedObject = id
        item.keyEquivalentModifierMask = modifiers
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "beforeMenu", message.frameInfo.isMainFrame,
              message.webView === web, let ids = message.body as? [String] else { return }
        enabledCommands = Set(ids)
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        guard let id = item.representedObject as? String else { return true }
        return window?.attachedSheet == nil && enabledCommands.contains(id)
    }

    @objc private func runCommand(_ sender: NSMenuItem) {
        guard let id = sender.representedObject as? String, window.attachedSheet == nil else { return }
        web.callAsyncJavaScript("return beforeCommand(command)",
            arguments:["command":id], in:nil, in:.page) { result in
            if case .success(let handled) = result, handled as? Bool == true { return }
            NSSound.beep()
        }
    }

    private func setupMenus() {
        let bar = NSMenu()
        let app = addMenu("Before", to:bar)
        app.addItem(withTitle:"关于 Before", action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent:"")
        addCommand(app,"设置…","settings",",")
        app.addItem(.separator())
        app.addItem(withTitle:"隐藏 Before", action:#selector(NSApplication.hide(_:)), keyEquivalent:"h")
        app.addItem(withTitle:"退出 Before", action:#selector(NSApplication.terminate(_:)), keyEquivalent:"q")

        let file = addMenu("文件", to:bar)
        addCommand(file,"选择文件…","open","o")
        addCommand(file,"快速检查…","quick","o",modifiers:[.command,.option])
        file.addItem(.separator())
        addCommand(file,"检查当前材料","run","\r")
        addCommand(file,"导出报告…","export","e")
        file.addItem(.separator())
        file.addItem(withTitle:"关闭窗口",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")

        let edit = addMenu("编辑", to:bar)
        for (title, command, key) in [("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle:title,action:Selector(command),keyEquivalent:key)
        }
        edit.addItem(.separator())
        addCommand(edit,"搜索检查结果","find","f")

        let view = addMenu("显示",to:bar)
        addCommand(view,"查找操作…","palette","k")
        addCommand(view,"切换侧栏","sidebar","s",modifiers:[.command,.control])
        view.addItem(.separator())
        addCommand(view,"工作台","home","1")
        addCommand(view,"检查记录","history","2")
        addCommand(view,"规则库","rules","3")
        let windows = addMenu("窗口",to:bar)
        windows.addItem(withTitle:"最小化",action:#selector(NSWindow.performMiniaturize(_:)),keyEquivalent:"m")
        windows.addItem(withTitle:"缩放",action:#selector(NSWindow.performZoom(_:)),keyEquivalent:"")
        NSApp.windowsMenu=windows
        NSApp.mainMenu=bar
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMenus()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name:"beforeMenu")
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
            if(!beforeCommand("open"))return false;
            if(!beforeCommand("settings") || !document.querySelector(".on")?.textContent.includes("设置"))return false;
            if(!beforeCommand("home") || !beforeCommand("palette"))return false;
            if(!document.querySelector("#actionSearch") || beforeCommand("settings"))return false;
            document.querySelector("dialog").close();
            const f = new File(["TODO"],"example.txt");
            const rows = await inspect(f);
            const xmlZip = new JSZip();
            const prolog=String.fromCharCode(0xFEFF)+'<?xml version="1.0" encoding="utf-8"?>';
            xmlZip.file('docProps/core.xml',prolog+'<coreProperties><creator>Example</creator></coreProperties>');
            xmlZip.file('ppt/presentation.xml',prolog+'<presentation xmlns:r="r"><sldIdLst><sldId r:id="a"/></sldIdLst></presentation>');
            xmlZip.file('ppt/_rels/presentation.xml.rels',prolog+'<Relationships><Relationship Id="a" Target="slides/slide1.xml"/></Relationships>');
            xmlZip.file('ppt/slides/slide1.xml',prolog+'<sld><p><t>Demo</t></p></sld>');
            const deck=new File([await xmlZip.generateAsync({type:'blob'})],'example.pptx');
            const decks=new Map();
            const slideRows=await inspect(deck,{decks});
            if(decks.get(deck)?.length!==1 || !slideRows.some(r=>r.title.startsWith('含作者')))return false;
            const pdf = await PDFLib.PDFDocument.create();
            pdf.addPage().drawText("Before smoke test");
            const doc = new File([await pdf.save()],"example.pdf");
            const checks = await inspect(doc);
            const bundle = await verifiedBundle([
                {file:f, name:"01_材料.txt", size:f.size},
                {file:doc, name:"02_示例.pdf", size:doc.size}
            ],()=>{},()=>true);
            if(!bundle || bundle.size < doc.size)return false;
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
                let menuOK = self.enabledCommands.contains("open") &&
                    !self.enabledCommands.contains("export") && self.smokePickerCalled
                print("Before WebKit smoke test:", value, "Mac menu and picker:", menuOK)
                guard (value as? Bool) == true, menuOK else { exit(1) }
                self.web.evaluateJavaScript("save(new Blob(['Before export test'], {type:'text/plain'}), 'test.txt')") { _, error in
                    if let error { print(error); exit(1) }
                }
            case .failure(let error):
                print(error)
                exit(1)
            }
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication) -> Bool { true }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        if CommandLine.arguments.contains("--smoke-test") {
            smokePickerCalled = parameters.allowsMultipleSelection
            completionHandler(nil)
            return
        }
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.beginSheetModal(for:window) { result in completionHandler(result == .OK ? panel.urls : nil) }
    }
    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction, decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        if action.shouldPerformDownload && action.request.url?.scheme == "blob" { decisionHandler(.download) }
        else if let url = action.request.url, url.isFileURL,
                url.standardizedFileURL == Bundle.main.resourceURL?.appendingPathComponent("Web/index.html").standardizedFileURL {
            decisionHandler(.allow)
        }
        else { decisionHandler(.cancel) }
    }
    func webView(_ webView:WKWebView, navigationAction:WKNavigationAction, didBecome download:WKDownload) {
        activeDownloads.insert(download)
        download.delegate = self
    }
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void) {
        if CommandLine.arguments.contains("--smoke-test") {
            let url = FileManager.default.temporaryDirectory.appendingPathComponent("Before-test-" + UUID().uuidString + ".txt")
            smokeOutput = url
            completionHandler(url)
            return
        }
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
    func downloadDidFinish(_ download: WKDownload) {
        activeDownloads.remove(download)
        if let url = smokeOutput {
            let exported = (try? String(contentsOf:url,encoding:.utf8)) == "Before export test"
            try? FileManager.default.removeItem(at:url)
            print("Mac file export:",exported)
            exit(exported ? 0 : 1)
        }
    }
    func download(_ download:WKDownload,didFailWithError error:Error,resumeData:Data?) {
        activeDownloads.remove(download)
        if CommandLine.arguments.contains("--smoke-test") { print(error); exit(1) }
        if (error as NSError).code != NSURLErrorCancelled {warn(error.localizedDescription)}
    }
}
