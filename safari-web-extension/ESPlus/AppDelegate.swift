import AppKit
import SafariServices

private let extensionBundleIdentifier = "by.eschools.plus.Extension"
private let journalURL = URL(string: "https://staff.e-schools.by/")!

private final class CardView: NSView {
    override var wantsUpdateLayer: Bool { true }

    override func updateLayer() {
        layer?.cornerRadius = 12
        layer?.borderWidth = 1
        layer?.borderColor = NSColor.separatorColor.cgColor
        layer?.backgroundColor = NSColor.controlBackgroundColor.cgColor
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow!
    private let statusDot = NSView()
    private let statusTitle = NSTextField(labelWithString: "Проверяем состояние расширения…")
    private let statusDetail = NSTextField(wrappingLabelWithString: "Это займёт пару секунд.")
    private var refreshTimer: Timer?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        buildMenu()
        buildWindow()
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        refreshState()
        refreshTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            self?.refreshState()
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    func applicationWillTerminate(_ notification: Notification) {
        refreshTimer?.invalidate()
    }

    private func buildMenu() {
        let menu = NSMenu()
        let appItem = NSMenuItem()
        menu.addItem(appItem)

        let appMenu = NSMenu()
        appMenu.addItem(
            withTitle: "О программе «Электронный журнал+»",
            action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)),
            keyEquivalent: ""
        )
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Скрыть", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Завершить", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let editItem = NSMenuItem()
        menu.addItem(editItem)
        let editMenu = NSMenu(title: "Правка")
        editMenu.addItem(withTitle: "Скопировать", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Выделить всё", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu

        NSApp.mainMenu = menu
    }

    private func buildWindow() {
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 540, height: 430),
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Электронный журнал+"
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed

        let root = NSView()
        window.contentView = root

        let stack = NSStackView()
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(stack)

        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 26),
            stack.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -26),
            stack.topAnchor.constraint(equalTo: root.topAnchor, constant: 24),
            stack.bottomAnchor.constraint(lessThanOrEqualTo: root.bottomAnchor, constant: -24),
        ])

        let iconView = NSImageView()
        iconView.image = NSWorkspace.shared.icon(forFile: Bundle.main.bundlePath)
        iconView.imageScaling = .scaleProportionallyUpOrDown
        iconView.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            iconView.widthAnchor.constraint(equalToConstant: 64),
            iconView.heightAnchor.constraint(equalToConstant: 64),
        ])

        let titleLabel = NSTextField(labelWithString: "Электронный журнал+")
        titleLabel.font = .systemFont(ofSize: 22, weight: .bold)
        let subtitleLabel = NSTextField(labelWithString: "Расширение для Safari")
        subtitleLabel.font = .systemFont(ofSize: 13)
        subtitleLabel.textColor = .secondaryLabelColor

        let titles = NSStackView(views: [titleLabel, subtitleLabel])
        titles.orientation = .vertical
        titles.alignment = .leading
        titles.spacing = 3

        let header = NSStackView(views: [iconView, titles])
        header.orientation = .horizontal
        header.alignment = .centerY
        header.spacing = 14
        stack.addArrangedSubview(header)

        let statusCard = CardView()
        statusCard.translatesAutoresizingMaskIntoConstraints = false

        statusDot.wantsLayer = true
        statusDot.layer?.cornerRadius = 5
        statusDot.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            statusDot.widthAnchor.constraint(equalToConstant: 10),
            statusDot.heightAnchor.constraint(equalToConstant: 10),
        ])

        statusTitle.font = .systemFont(ofSize: 13.5, weight: .semibold)
        statusTitle.lineBreakMode = .byTruncatingTail
        statusDetail.font = .systemFont(ofSize: 12)
        statusDetail.textColor = .secondaryLabelColor
        statusDetail.maximumNumberOfLines = 2

        let statusText = NSStackView(views: [statusTitle, statusDetail])
        statusText.orientation = .vertical
        statusText.alignment = .leading
        statusText.spacing = 2

        let statusRow = NSStackView(views: [statusDot, statusText])
        statusRow.orientation = .horizontal
        statusRow.alignment = .centerY
        statusRow.spacing = 10
        statusRow.translatesAutoresizingMaskIntoConstraints = false

        statusCard.addSubview(statusRow)
        NSLayoutConstraint.activate([
            statusRow.leadingAnchor.constraint(equalTo: statusCard.leadingAnchor, constant: 14),
            statusRow.trailingAnchor.constraint(equalTo: statusCard.trailingAnchor, constant: -14),
            statusRow.topAnchor.constraint(equalTo: statusCard.topAnchor, constant: 12),
            statusRow.bottomAnchor.constraint(equalTo: statusCard.bottomAnchor, constant: -12),
        ])
        stack.addArrangedSubview(statusCard)
        statusCard.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true

        let settingsButton = NSButton(
            title: "Открыть настройки Safari",
            target: self,
            action: #selector(openSafariSettings)
        )
        settingsButton.bezelStyle = .rounded
        settingsButton.controlSize = .large
        settingsButton.keyEquivalent = "\r"

        let journalButton = NSButton(
            title: "Открыть журнал",
            target: self,
            action: #selector(openJournal)
        )
        journalButton.bezelStyle = .rounded
        journalButton.controlSize = .large

        let refreshButton = NSButton(
            title: "Проверить снова",
            target: self,
            action: #selector(refreshClicked)
        )
        refreshButton.bezelStyle = .rounded
        refreshButton.controlSize = .large

        let buttons = NSStackView(views: [settingsButton, journalButton, refreshButton])
        buttons.orientation = .horizontal
        buttons.alignment = .centerY
        buttons.spacing = 8
        stack.addArrangedSubview(buttons)

        let stepsTitle = NSTextField(labelWithString: "Как включить")
        stepsTitle.font = .systemFont(ofSize: 12.5, weight: .semibold)
        stack.addArrangedSubview(stepsTitle)

        let steps = NSTextField(
            wrappingLabelWithString: """
            1. Включите «Электронный журнал+» в Настройках Safari → Расширения.
            2. Разрешите расширению доступ к staff.e-schools.by.
            3. Откройте журнал — кнопка с шапочкой появится в правом нижнем углу.
            """
        )
        steps.font = .systemFont(ofSize: 12.5)
        steps.textColor = .secondaryLabelColor
        steps.maximumNumberOfLines = 0
        stack.addArrangedSubview(steps)
        steps.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true

        let isUnsigned = Bundle.main.object(forInfoDictionaryKey: "ESPlusUnsignedBuild") as? Bool ?? false
        if isUnsigned {
            let warning = NSTextField(
                wrappingLabelWithString: "Сборка подписана локально. После каждого перезапуска Safari сначала включайте «Разработка» → «Разрешить неподписанные расширения» (потребуется пароль Mac), затем включайте расширение в Настройках Safari → Расширения."
            )
            warning.font = .systemFont(ofSize: 12)
            warning.textColor = .systemOrange
            warning.maximumNumberOfLines = 0
            stack.addArrangedSubview(warning)
            warning.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        }
    }

    private func setStatus(title: String, detail: String, color: NSColor) {
        statusTitle.stringValue = title
        statusDetail.stringValue = detail
        statusDot.layer?.backgroundColor = color.cgColor
    }

    @objc private func refreshClicked() {
        refreshState()
    }

    private func refreshState() {
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionBundleIdentifier) { [weak self] state, error in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if let state = state, error == nil {
                    if state.isEnabled {
                        self.setStatus(
                            title: "Расширение включено в Safari",
                            detail: "Откройте staff.e-schools.by и нажмите кнопку с шапочкой в правом нижнем углу.",
                            color: .systemGreen
                        )
                    } else {
                        self.setStatus(
                            title: "Расширение установлено, но выключено",
                            detail: "Включите переключатель «Электронный журнал+» в Настройках Safari → Расширения.",
                            color: .systemOrange
                        )
                    }
                } else {
                    self.setStatus(
                        title: "Расширение пока не загружено Safari",
                        detail: "Откройте Настройки Safari → Расширения и включите «Электронный журнал+». Для локальной сборки сначала разрешите неподписанные расширения в меню «Разработка».",
                        color: .secondaryLabelColor
                    )
                }
            }
        }
    }

    @objc private func openSafariSettings() {
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionBundleIdentifier) { [weak self] error in
            guard let error = error else { return }
            DispatchQueue.main.async {
                let alert = NSAlert()
                alert.alertStyle = .warning
                alert.messageText = "Не удалось открыть настройки Safari"
                alert.informativeText = error.localizedDescription
                alert.addButton(withTitle: "OK")
                if let window = self?.window {
                    alert.beginSheetModal(for: window)
                } else {
                    alert.runModal()
                }
            }
        }
    }

    @objc private func openJournal() {
        NSWorkspace.shared.open(journalURL)
    }
}

let application = NSApplication.shared
let delegate = AppDelegate()
application.delegate = delegate
application.run()
