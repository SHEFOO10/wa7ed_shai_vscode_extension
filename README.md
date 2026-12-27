# Wa7ed Shai - Tea Reminder Extension 🍵

A friendly VS Code extension that reminds you to take a tea break by playing a "يكلاني واحد شاي" sound notification.

## ✨ Features

- **Automatic Reminders:** Plays the sound at your preferred interval to nudge you into a tea break.
- **Customizable Interval:** Choose how often you want to be reminded (from 30 minutes up to 4 hours).
- **Custom Sound:** Use your own `.wav` or `.mp3` file.
- **Snooze From the Notification:** The reminder popup has two buttons - `أجّل ١٠ دقايق` (snooze 10 minutes) and `بطّل لحد بكرة` (pause until tomorrow morning).
- **Live Countdown:** The status bar shows `☕ 12m` and counts down to the next reminder.
- **One Sound Per Machine:** Every VS Code window runs the extension, but only one window plays each reminder, so three windows do not mean three sounds.
- **Quiet When You Are Away:** If the window is not focused the reminder is skipped, and the countdown restarts when you come back.
- **Works Everywhere:** Runs on the UI side, so the sound plays on your own machine on WSL, Remote-SSH and Codespaces too.
- **Cross-Platform:** Windows, macOS and Linux.

## 🚀 Usage

Once installed, the extension activates automatically when you open VS Code.

### Commands

Open the Command Palette (`Ctrl+Shift+P` or `Cmd+Shift+P` on Mac) and search for:

- **`Shai Reminder: Menu`**: Click the `☕` status bar item for the same menu - play now, pause one hour, or open settings.
- **`Shai Reminder: Play Sound Now`**: Manual trigger.
- **`Shai Reminder: Set Reminder Interval`**: Quickly change the time between reminders.
- **`Shai Reminder: Choose Custom Sound`**: Select your own audio file.
- **`Shai Reminder: Open Settings`**: View and edit all extension configurations.

## ⚙️ Configuration

You can customize the extension in VS Code Settings (`Ctrl+,`):

- `shaiReminder.enabled`: Turn the reminder on or off (default: true).
- `shaiReminder.intervalMinutes`: Minutes between reminders (30 - 240).
- `shaiReminder.showNotifications`: Toggle visual popup messages (default: true).
- `shaiReminder.customSoundPath`: Path to your own audio file (`.wav` or `.mp3`).

## 🔊 Sound playback

- **Windows:** plays through the WPF `MediaPlayer`, so both `.wav` and `.mp3` work.
- **macOS:** uses `afplay`.
- **Linux:** tries `paplay`, `aplay`, `ffplay` or `play` for `.wav`, and `ffplay`, `mpv`, `mpg123` or `play` for `.mp3`. Install at least one of them (`sudo apt install pulseaudio-utils alsa-utils ffmpeg`) or no sound will play.
- If playback fails you get a warning that names the file and the error instead of silence.

## 📝 Why This Extension?

Long coding sessions can lead to fatigue and reduced productivity. This extension helps you:

- Stay hydrated and refreshed.
- Take regular breaks from the screen.
- Maintain a healthy routine while coding.

## 🤝 Contributing

Feel free to open issues or submit pull requests on the [GitHub repository](https://github.com/SHEFOO10/wa7ed_shai_vscode_extension).
