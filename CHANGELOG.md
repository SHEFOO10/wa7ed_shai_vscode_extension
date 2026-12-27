# Change Log

All notable changes to the "wa7ed-shai" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [1.0.1] - 2026-12-27

### Fixed

- Sound now works on WSL, Remote-SSH and Codespaces. The extension declares `"extensionKind": ["ui"]`, so it runs on your local machine instead of the remote host that has no speakers.
- `.mp3` files now play on Windows. `System.Media.SoundPlayer` only understands `.wav`, so playback goes through the WPF `MediaPlayer` (`PresentationCore`), which handles both formats.
- A failed playback is no longer silent: you get a warning with the file name and the error, plus a shortcut to the settings.
- Linux playback no longer stops after the first player that is missing; it tries every available player for the file type.

### Added

- `shaiReminder.enabled` setting to switch the reminder off completely.
- Notification buttons: `أجّل ١٠ دقايق` (snooze 10 minutes) and `بطّل لحد بكرة` (pause until 9:00 the next morning).
- Status bar countdown (`☕ 12m`) that opens a quick pick on click: play now, pause one hour, or open settings.
- GitHub Actions workflow that builds a `.vsix` on every `v*` tag. Publishing stays manual.

### Changed

- The timer is self-scheduling with a `nextAt` timestamp instead of a fixed `setInterval`, so snooze, pause and interval changes take effect immediately.
- Only the first VS Code window to fire plays the reminder, so several open windows no longer play several sounds.
- Reminders are skipped while the window is not focused, and the countdown restarts when you focus it again.
- The bundled sound is now mono 22.05 kHz (161 KB) instead of 644 KB stereo 44.1 kHz, which cuts the extension size by roughly 480 KB.
- `dist/` and the packaged `.vsix` are no longer committed; `pnpm-lock.yaml`, `*.vsix` and `.github/` are excluded from the package.
